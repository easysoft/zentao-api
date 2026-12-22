import { RequestLifetime } from './request-lifetime.js';
import { isZentaoConfigFetchError, ZentaoError } from '../misc/errors.js';
import { parseZentaoVersion } from '../misc/zentao-version.js';
import { assertInsecureSupported, fetchWithInsecureTls } from '../misc/environment.js';
import { getGlobalOptions, setGlobalOptions } from '../misc/global-options.js';
import { getWriteAttempt, isWriteRejectionStatus } from './write-attempt.js';
import { getProfileOrThrow, saveLoginProfile, switchProfile, updateProfileServerConfig } from '../profiles/index.js';
import { isPlainObject, isRecord } from '../utils/object.js';
import { normalizeSiteUrl } from '../utils/url.js';
import type {
  ActionAssistant,
  ClientRequestOptions,
  ClientResponseType,
  FromProfileOptions,
  GetZentaoConfigOptions,
  HttpMethod,
  ServerConfig,
  ZentaoClientOptions,
  ZentaoProfileConfig,
} from '../types/index.js';

const DEFAULT_TIMEOUT = 10000;
const CONFIG_MAX_AGE = 24 * 60 * 60 * 1000;
const ACTION_ASSISTANT_HEADER = 'ZenTao-Action-Assistant';
/** @internal */
export const captureFileSession = Symbol('captureFileSession');
/** @internal */
export const reserveFileBatch = Symbol('reserveFileBatch');

function serializeActionAssistant(value: ActionAssistant): string {
  if (typeof value === 'string') return value;
  const invalidField = /[<>\u0000-\u001f\u007f-\u009f]/;
  if (!isRecord(value) || typeof value.name !== 'string' || !value.name.trim() || invalidField.test(value.name)
    || (value.info !== undefined && (typeof value.info !== 'string' || invalidField.test(value.info)))) {
    throw new ZentaoError('E_INVALID_PARAM', {
      param: 'actionAssistant',
      value: 'Expected a non-empty name and optional info without angle brackets or control characters.',
    });
  }
  const name = value.name.trim();
  const info = value.info?.trim();
  return info ? `${name} <${info}>` : name;
}

function isServerConfig(value: unknown): value is ServerConfig {
  return isRecord(value) && typeof value.version === 'string' && value.version.trim().length > 0;
}

function appendQueryValue(search: URLSearchParams, key: string, value: unknown): void {
  if (value === undefined) return;
  if (Array.isArray(value)) {
    value.forEach((item, index) => appendQueryValue(search, `${key}[${index}]`, item));
    return;
  }
  if (isPlainObject(value)) {
    for (const [childKey, childValue] of Object.entries(value)) {
      appendQueryValue(search, `${key}[${childKey}]`, childValue);
    }
    return;
  }
  search.append(key, value === null ? '' : String(value));
}

/** 拼接 API 路径与查询参数；结构化值使用 deepObject 风格的方括号键。 */
function buildUrl(baseUrl: string, path: string, query?: ClientRequestOptions['query']): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${baseUrl}${normalizedPath}`);

  for (const [key, value] of Object.entries(query ?? {})) {
    appendQueryValue(url.searchParams, key, value);
  }

  return url.toString();
}

function isInstanceOfGlobal(value: unknown, name: 'FormData' | 'URLSearchParams' | 'Blob' | 'ReadableStream'): boolean {
  const ctor = globalThis[name];
  return typeof ctor === 'function' && value instanceof ctor;
}

function isArrayBufferBody(value: unknown): value is ArrayBuffer | ArrayBufferView {
  return value instanceof ArrayBuffer || ArrayBuffer.isView(value);
}

function appendFormValue(form: URLSearchParams, key: string, value: unknown): void {
  if (value === undefined) return;
  if (Array.isArray(value)) {
    for (const item of value) appendFormValue(form, key, item);
    return;
  }
  form.append(key, value === null ? '' : String(value));
}

function serializeBody(body: unknown, bodyType: ClientRequestOptions['bodyType'], headers: Headers): BodyInit | undefined {
  if (body === undefined || body === null) return undefined;

  if (isInstanceOfGlobal(body, 'ReadableStream')) {
    throw new ZentaoError('E_INVALID_PARAM', { param: 'body', value: 'ReadableStream' });
  }

  if (bodyType === 'form') {
    const form = body instanceof URLSearchParams ? body : new URLSearchParams();
    if (!(body instanceof URLSearchParams) && isPlainObject(body)) {
      for (const [key, value] of Object.entries(body)) appendFormValue(form, key, value);
    } else if (!(body instanceof URLSearchParams)) {
      throw new ZentaoError('E_INVALID_PARAM', { param: 'body', value: String(body) });
    }
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/x-www-form-urlencoded;charset=UTF-8');
    }
    return form;
  }

  if (
    bodyType === 'raw' ||
    typeof body === 'string' ||
    isArrayBufferBody(body) ||
    isInstanceOfGlobal(body, 'FormData') ||
    isInstanceOfGlobal(body, 'URLSearchParams') ||
    isInstanceOfGlobal(body, 'Blob')
  ) {
    return body as BodyInit;
  }

  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return JSON.stringify(body);
}

/** 按指定策略解析响应；默认优先 JSON，失败后保留原始文本。 */
async function parseResponse(response: Response, responseType: Exclude<ClientResponseType, 'response'> = 'auto'): Promise<unknown> {
  if (responseType === 'arrayBuffer') return response.arrayBuffer();
  if (responseType === 'blob') return response.blob();
  if (responseType === 'text') return response.text();
  if (responseType === 'json') {
    const text = await response.text();
    return text === '' ? undefined : JSON.parse(text);
  }

  const text = await response.text();
  if (text === '') return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}


/**
 * 禅道 API 客户端，封装一次次原始 HTTP 调用。
 *
 * 主要职责：
 * - 站点根地址规范化与 `/api.php/v2` 拼接
 * - 自动注入 `Token` 头
 * - 请求超时控制（基于 {@link AbortController}）
 * - 可选的 TLS 跳过校验（仅 Node.js 运行时）
 * - 响应体的 JSON 解析与错误归一化
 *
 * 适合直接调用裸 API；若希望按模块/动作名调用并自动组装路径、参数、分页，
 * 请改用 {@link request}。
 */
export class ZentaoClient {
  /** 禅道站点根地址，不包含 `/api.php/v2`。 */
  readonly siteUrl: string;
  /** 禅道 API v2 根地址，等于 `siteUrl + '/api.php/v2'`。 */
  readonly baseUrl: string;
  private token?: string;
  private fileBatches?: Map<string, { target: string | symbol; claims: number }>;
  private readonly timeout?: number;
  private readonly insecure?: boolean;
  private readonly actionAssistant?: ActionAssistant;
  private profileKey?: string;
  private serverConfig?: ServerConfig;
  private serverConfigFetchedAt?: string;
  private configRequest?: Promise<ServerConfig>;

  /**
   * 使用完整配置创建客户端。
   *
   * @param options - 客户端配置，参见 {@link ZentaoClientOptions}。
   * @throws {ZentaoError} `E_INVALID_BASE_URL` —— `baseUrl` 无法解析为合法的 http(s) URL。
   */
  constructor(options: ZentaoClientOptions);
  /**
   * 使用站点根地址创建客户端。
   *
   * @param baseUrl - 禅道站点根地址，例如 `https://zentao.example.com`；
   *   若误传 `/api.php/v2` 后缀会自动剥离。
   * @throws {ZentaoError} `E_INVALID_BASE_URL` —— 地址不合法或协议非 http(s)。
   */
  constructor(baseUrl: string);
  constructor(input: ZentaoClientOptions | string) {
    const options = typeof input === 'string' ? { baseUrl: input } : input;
    this.siteUrl = normalizeSiteUrl(options.baseUrl);
    this.baseUrl = `${this.siteUrl}/api.php/v2`;
    this.token = options.token;
    this.timeout = options.timeout;
    this.insecure = options.insecure;
    this.actionAssistant = options.actionAssistant;
  }

  /** @internal Reserve an explicit batch before any uploads; only failed writes release their claim. */
  [reserveFileBatch](uid: string, target: string | symbol): () => void {
    this.fileBatches ??= new Map();
    const batches = this.fileBatches;
    const batch = batches.get(uid) ?? { target, claims: 0 };
    if (batch.target !== target) {
      throw new ZentaoError('E_INVALID_PARAM', { param: 'uid', value: 'An upload batch can only belong to one object.' });
    }
    batch.claims++;
    batches.set(uid, batch);
    return () => {
      if (--batch.claims === 0) batches.delete(uid);
    };
  }

  /** @internal Check that uploads and their object save still use the same Token. */
  [captureFileSession](): () => void {
    const token = this.token;
    return () => {
      if (this.token !== token) throw new ZentaoError('E_FILE_SESSION_CHANGED');
    };
  }

  /**
   * 发起一次原始 API 请求。
   *
   * 选项优先级：本次调用 `options` > 全局选项（{@link getGlobalOptions}） > 客户端构造时默认值。
   *
   * 特殊处理：
   * - 默认 HTTP 方法为 `GET`，`GET` 请求即使提供了 `options.body` 也不会发送，避免被部分代理/浏览器拒绝。
   * - 不自动跟随重定向，避免把 `Token` 或请求体转发到另一个地址。
   * - 非空响应优先按 JSON 解析；解析失败时回落为字符串原文。
   * - 业务层失败（即响应体 `{ status: "fail" }`）不会抛出，仍按原样返回；只有 HTTP/网络/超时等传输层错误才会抛错。
   * - `insecure` 仅在 Node.js 下可用，浏览器中传入会抛 `E_INSECURE_BROWSER`。
   *
   * @param path - 相对 {@link baseUrl} 的路径，可省略前导 `/`。
   * @param options - 单次请求选项，参见 {@link ClientRequestOptions}。
   * @returns 解析后的响应体；当响应为空字符串时返回 `undefined`。
   * @throws {ZentaoError} 可能抛出 `E_HTTP_ERROR`（非 2xx 状态）、`E_NETWORK_ERROR`（底层 fetch 失败）、
   *   `E_TIMEOUT`（超过 `timeout`）、`E_ABORTED`（外部信号取消）或
   *   `E_INSECURE_BROWSER`（浏览器中开启了 `insecure`）；传入 `ReadableStream` 请求体或无效的
   *   `actionAssistant` 对象时会抛 `E_INVALID_PARAM`。
   */
  async request(path: string, options: ClientRequestOptions & { responseType: 'response' }): Promise<Response>;
  async request(path: string, options: ClientRequestOptions & { responseType: 'arrayBuffer' }): Promise<ArrayBuffer>;
  async request(path: string, options: ClientRequestOptions & { responseType: 'blob' }): Promise<Blob>;
  async request<T = unknown>(path: string, options?: ClientRequestOptions): Promise<T>;
  async request(path: string, options: ClientRequestOptions = {}): Promise<unknown> {
    const write = getWriteAttempt(options);
    if (write) write.phase = 'preparing';
    const url = buildUrl(this.baseUrl, path, options.query);
    if (write) write.phase = 'dispatching';
    return this.fetch(url, options, this.token);
  }

  /**
   * 使用完整 URL 发起请求，复用 API 与站点配置的传输层。
   *
   * @param url - 完整请求 URL，包含所需的查询参数。
   * @param options - 单次请求选项；其中 `query` 需由调用方预先拼入 `url`。
   * @param token - 显式注入的 Token；省略时不自动使用实例保存的 Token。
   * @param fetchOptions - 原生 fetch 的缓存与凭据选项。
   * @returns 按 `options.responseType` 解析的响应体，默认优先 JSON，失败后返回文本。
   * @throws {ZentaoError} 传输层失败时抛出，详见 {@link ZentaoClient.request}。
   */
  async fetch(
    url: string,
    options: ClientRequestOptions,
    token?: string,
    fetchOptions: Pick<RequestInit, 'cache' | 'credentials'> = {},
  ): Promise<unknown> {
    const write = getWriteAttempt(options);
    if (write) write.phase = 'preparing';
    const globals = getGlobalOptions();
    const method: HttpMethod = options.method ?? 'GET';
    const timeout = options.timeout ?? globals.timeout ?? this.timeout ?? DEFAULT_TIMEOUT;
    const insecure = options.insecure ?? globals.insecure ?? this.insecure;
    assertInsecureSupported(insecure);
    const headers = new Headers(options.headers);
    const actionAssistant = options.actionAssistant !== undefined
      ? options.actionAssistant
      : headers.get(ACTION_ASSISTANT_HEADER)
        ?? (globals.actionAssistant !== undefined ? globals.actionAssistant : this.actionAssistant);
    if (actionAssistant !== undefined) {
      const value = serializeActionAssistant(actionAssistant);
      if (value === '') headers.delete(ACTION_ASSISTANT_HEADER);
      else headers.set(ACTION_ASSISTANT_HEADER, value);
    }
    if (token) {
      headers.set('Token', token);
    }
    const init: RequestInit = {
      method,
      headers,
      redirect: 'manual',
      ...fetchOptions,
    };
    // GET 请求不携带 body，避免浏览器和部分代理拒绝请求。
    if (options.body !== undefined && method !== 'GET') {
      init.body = serializeBody(options.body, options.bodyType, headers);
    }

    // 先完成同步序列化，再启动计时器，避免序列化失败遗留活动 timer。
    const lifetime = new RequestLifetime(timeout, options.signal);
    init.signal = lifetime.signal;

    try {
      if (write && !lifetime.signal.aborted) write.phase = 'dispatching';
      const response = await fetchWithInsecureTls(insecure, url, init);
      if (!response.ok) {
        if (write && isWriteRejectionStatus(response.status)) write.outcome = 'rejected';
        throw new ZentaoError('E_HTTP_ERROR', {
          status: response.status,
          statusText: response.statusText,
        }, {
          url: response.url,
          status: response.status,
          statusText: response.statusText,
          body: await response.text().catch(() => undefined),
        });
      }
      if (options.responseType === 'response') {
        if (write) write.responseBodyError = cause => lifetime.asError(cause);
        return lifetime.transferTo(response);
      }
      return await parseResponse(response, options.responseType);
    } catch (error) {
      throw lifetime.asError(error);
    } finally {
      lifetime.finish();
    }
  }

  /**
   * 匿名获取禅道站点 `/?mode=getconfig` 配置，只需站点地址，无需登录或 profile。
   *
   * 不发送 API Token 或操作辅助工具标记，浏览器请求显式省略 Cookie 等凭据，不受 API Token 过期影响。
   *
   * 默认复用不超过 24 小时的缓存；缺失、过期或时间异常时重新获取。
   * `forceRefresh: true` 忽略缓存。同一客户端的并发刷新共用首次调用的传输选项；
   * 后加入的调用仍可通过自己的 signal 取消等待。
   * 成功后更新实例缓存；启用 `persistProfiles` 且绑定了 profile 时仅更新其配置和获取时间。
   * 返回独立副本，修改返回值不会改变缓存。此方法不会忽略配置获取错误。
   *
   * @param options - 缓存、超时、TLS 与取消选项。
   * @returns 服务器配置。
   * @throws {ZentaoError} 传输错误、`E_INVALID_ZENTAO_CONFIG`、`E_INVALID_ZENTAO_VERSION` 或 profile 存储错误。
   */
  async getZentaoConfig(options: GetZentaoConfigOptions = {}): Promise<ServerConfig> {
    const config = await this.loadZentaoConfig(options, getGlobalOptions().persistProfiles ? this.profileKey : undefined);
    return structuredClone(config);
  }

  private async loadZentaoConfig(options: GetZentaoConfigOptions, profileKey?: string): Promise<ServerConfig> {
    if (options.signal?.aborted) throw new ZentaoError('E_ABORTED');
    // 刷新进行中时等待其结果，避免同一批调用混用旧缓存和新配置。
    if (this.configRequest) return this.waitForConfig(this.configRequest, options.signal);
    const fetchedAt = typeof this.serverConfigFetchedAt === 'string' ? Date.parse(this.serverConfigFetchedAt) : NaN;
    const age = Date.now() - fetchedAt;
    if (!options.forceRefresh && isServerConfig(this.serverConfig) && age >= 0 && age <= CONFIG_MAX_AGE) {
      parseZentaoVersion(this.serverConfig.version);
      return this.serverConfig;
    }

    const pending = this.fetch(buildUrl(this.siteUrl, '/', { mode: 'getconfig' }), {
      method: 'GET', timeout: options.timeout, insecure: options.insecure, signal: options.signal,
      actionAssistant: '',
    }, undefined, { cache: 'no-store', credentials: 'omit' }).then(async (config) => {
      if (!isServerConfig(config)) throw new ZentaoError('E_INVALID_ZENTAO_CONFIG');
      parseZentaoVersion(config.version);
      const timestamp = new Date().toISOString();
      if (profileKey) await updateProfileServerConfig(profileKey, config, timestamp);
      this.serverConfig = config;
      this.serverConfigFetchedAt = timestamp;
      return config;
    });
    this.configRequest = pending;
    try {
      return await pending;
    } finally {
      this.configRequest = undefined;
    }
  }

  private async waitForConfig(pending: Promise<ServerConfig>, signal?: AbortSignal): Promise<ServerConfig> {
    if (!signal) return pending;
    let onAbort: () => void;
    const aborted = new Promise<never>((_, reject) => {
      onAbort = () => reject(new ZentaoError('E_ABORTED'));
      signal.addEventListener('abort', onAbort, { once: true });
      if (signal.aborted) onAbort();
    });
    try {
      return await Promise.race([pending, aborted]);
    } finally {
      signal.removeEventListener('abort', onAbort!);
    }
  }

  /**
   * 发起 `GET` 请求。
   *
   * @typeParam T - 期望的响应体类型；调用方负责类型收窄，SDK 不做运行时校验。
   * @param path - 相对 {@link baseUrl} 的路径。
   * @returns 解析后的响应体（强转为 `T`）。
   * @throws {ZentaoError} 传输层失败时抛出，详见 {@link ZentaoClient.request}。
   */
  async get<T>(path: string, options: Omit<ClientRequestOptions, 'method' | 'body' | 'bodyType'> = {}): Promise<T> {
    return this.request(path, { ...options, method: 'GET' }) as Promise<T>;
  }

  /**
   * 发起 `POST` 请求，`body` 会被序列化为 JSON。
   *
   * @typeParam T - 期望的响应体类型。
   * @param path - 相对 {@link baseUrl} 的路径。
   * @param body - JSON 请求体，传入对象/数组将被 `JSON.stringify`。
   * @returns 解析后的响应体（强转为 `T`）。
   * @throws {ZentaoError} 传输层失败时抛出，详见 {@link ZentaoClient.request}。
   */
  async post<T>(path: string, body: unknown, options: Omit<ClientRequestOptions, 'method'> = {}): Promise<T> {
    return this.request(path, { ...options, method: 'POST', body }) as Promise<T>;
  }

  /**
   * 发起 `PUT` 请求，`body` 会被序列化为 JSON。
   *
   * @typeParam T - 期望的响应体类型。
   * @param path - 相对 {@link baseUrl} 的路径。
   * @param body - JSON 请求体。
   * @returns 解析后的响应体（强转为 `T`）。
   * @throws {ZentaoError} 传输层失败时抛出，详见 {@link ZentaoClient.request}。
   */
  async put<T>(path: string, body: unknown, options: Omit<ClientRequestOptions, 'method'> = {}): Promise<T> {
    return this.request(path, { ...options, method: 'PUT', body }) as Promise<T>;
  }

  /**
   * 发起 `DELETE` 请求。
   *
   * @typeParam T - 期望的响应体类型。
   * @param path - 相对 {@link baseUrl} 的路径。
   * @returns 解析后的响应体（强转为 `T`）。
   * @throws {ZentaoError} 传输层失败时抛出，详见 {@link ZentaoClient.request}。
   */
  async delete<T>(path: string, options: Omit<ClientRequestOptions, 'method' | 'body' | 'bodyType'> = {}): Promise<T> {
    return this.request(path, { ...options, method: 'DELETE' }) as Promise<T>;
  }

  /**
   * 使用账号密码登录禅道。
   *
   * 验证成功后强制获取一次站点配置，再把返回的 Token 写入当前客户端实例；
   * 配置获取失败默认阻断登录，只有全局 `skipVersionCheckOnConfigError` 可允许继续。
   * 全局 `version` 不跳过登录时的配置获取。
   * 当全局 `persistProfiles` 为真时，会同时把账号、Token、用户信息、服务端配置和
   * 客户端偏好（仅在显式设置过 `timeout` / `insecure` 时）持久化为本地 profile，
   * 并切换为当前 profile，方便下次通过 {@link ZentaoClient.fromProfile} 直接登录态恢复。
   * 重新登录同一账号时保留已有自定义字段，以及未被显式覆盖的客户端偏好。
   * 保存的 `timeout` / `insecure` 与请求一致：全局显式值优先于实例默认值。
   *
   * @param account - 禅道用户账号。
   * @param password - 禅道用户密码（明文，仅在传输层 TLS 内使用）。
   * @returns 登录成功后返回的 API Token。
   * @throws {ZentaoError} 服务端明确返回 `status: "fail"` 时抛出 `E_LOGIN_FAILED`。
   *   响应格式无效或登录成功时未返回非空字符串 Token，抛出 `E_INVALID_LOGIN_RESPONSE`。
   *   也可能因底层 {@link ZentaoClient.request} 而抛出 HTTP/网络/超时错误。
   */
  async login(account: string, password: string): Promise<string> {
    const response = await this.post<unknown>('/users/login', { account, password });
    if (!isRecord(response)) throw new ZentaoError('E_INVALID_LOGIN_RESPONSE');
    if (response.status === 'fail') throw new ZentaoError('E_LOGIN_FAILED');
    if (response.status !== 'success' || typeof response.token !== 'string' || !response.token.trim()) {
      throw new ZentaoError('E_INVALID_LOGIN_RESPONSE');
    }
    const globals = getGlobalOptions();
    let serverConfig: ServerConfig | undefined;
    try {
      // 共用 getZentaoConfig 的获取流程，但登录确认前不能刷新之前绑定的账号。
      serverConfig = await this.loadZentaoConfig({ forceRefresh: true });
    } catch (error) {
      if (!globals.skipVersionCheckOnConfigError || !isZentaoConfigFetchError(error)) throw error;
    }
    let profileKey: string | undefined;
    if (globals.persistProfiles) {
      const config: ZentaoProfileConfig = {};
      const timeout = globals.timeout ?? this.timeout;
      const insecure = globals.insecure ?? this.insecure;
      if (timeout !== undefined) config.timeout = timeout;
      if (insecure !== undefined) config.insecure = insecure;

      const profile = await saveLoginProfile({
        server: this.siteUrl,
        account,
        token: response.token,
        user: isRecord(response.user) ? response.user : undefined,
        serverConfig: serverConfig ? structuredClone(serverConfig) : undefined,
        serverConfigFetchedAt: serverConfig ? this.serverConfigFetchedAt : undefined,
        config: Object.keys(config).length > 0 ? config : undefined,
      });
      profileKey = profile.key;
    }
    if (this.token !== response.token) this.fileBatches = undefined;
    this.token = response.token;
    this.profileKey = profileKey;
    return response.token;
  }

  /**
   * 创建客户端实例，语义等同于 `new ZentaoClient(options)`，便于链式调用。
   *
   * @param options - 客户端配置，参见 {@link ZentaoClientOptions}。
   * @returns 新建的客户端实例。
   * @throws {ZentaoError} 同 {@link ZentaoClient | 构造函数}：`E_INVALID_BASE_URL` 等。
   */
  static create(options: ZentaoClientOptions): ZentaoClient {
    return new ZentaoClient(options);
  }

  /**
   * 创建客户端并写入全局选项，作为 {@link request} 默认使用的实例。
   *
   * 适合应用入口处一次性完成初始化，后续 `request("module/action", params)` 可省略 `options.client`。
   * 多次调用会覆盖上一次的全局客户端。
   *
   * @param options - 客户端配置，参见 {@link ZentaoClientOptions}。
   * @returns 新建并已注册为全局默认的客户端实例。
   * @throws {ZentaoError} 同 {@link ZentaoClient | 构造函数}：`E_INVALID_BASE_URL` 等。
   */
  static init(options: ZentaoClientOptions): ZentaoClient {
    const client = new ZentaoClient(options);
    setGlobalOptions({ client });
    return client;
  }

  /**
   * 根据本地持久化 profile 创建客户端。
   *
   * 默认调用 {@link switchProfile}：若 `profileKey` 存在则刷新其 `lastUsedTime` 并设为当前 profile；
   * 不传 `profileKey` 时使用当前 profile。Profile 中保存的 `timeout` / `insecure` 偏好也会被带回到客户端实例。
   * `activate: false` 时只读存储，不切换账号、不更新时间，支持可读但不可写的存储。
   * 两种模式均不替换全局客户端；后续配置刷新是否写回仍由全局 `persistProfiles` 控制。
   *
   * @param profileKey - 可选的 profile key，格式为 `account@server`；不传时使用当前 profile。
   * @param options - 恢复选项；默认保持切换当前 profile 的行为。
   * @returns 用 profile 还原后的客户端实例。
   * @throws {ZentaoError} `E_NO_PROFILE`（无任何 profile 且未传 key）、`E_PROFILE_NOT_FOUND`（指定 key 不存在）、
   *   `E_PROFILE_STORAGE_INVALID`（存储内容不合法）、`E_PROFILE_STORAGE_UNAVAILABLE`（运行时无法访问持久化存储）。
   */
  static async fromProfile(profileKey?: string, options: FromProfileOptions = {}): Promise<ZentaoClient> {
    const activeProfile = options.activate === false ? await getProfileOrThrow(profileKey) : await switchProfile(profileKey);
    const client = new ZentaoClient({
      baseUrl: activeProfile.server,
      token: activeProfile.token,
      timeout: typeof activeProfile.config?.timeout === 'number' ? activeProfile.config.timeout : undefined,
      insecure: typeof activeProfile.config?.insecure === 'boolean' ? activeProfile.config.insecure : undefined,
    });
    client.profileKey = activeProfile.key;
    client.serverConfig = activeProfile.serverConfig;
    client.serverConfigFetchedAt = activeProfile.serverConfigFetchedAt;
    return client;
  }
}
