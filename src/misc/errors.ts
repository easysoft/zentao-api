import type { WriteOutcome } from '../types/response.js';

/**
 * SDK 已知错误码到默认消息的映射表。
 *
 * 每条消息允许带 `{key}` 占位符，由 {@link ZentaoError} 构造时使用 `replacements`
 * 进行字面量替换。此对象使用 `as const`，可直接作为类型来源约束错误码。
 */
export const ERRORS = {
  E_INVALID_BASE_URL: 'Invalid ZenTao baseUrl.',
  E_NO_GLOBAL_CLIENT: 'No global client configured. Call ZentaoClient.init() or pass options.client.',
  E_HTTP_ERROR: 'HTTP request failed: {status} {statusText}',
  E_NETWORK_ERROR: 'Network request failed: {message}',
  E_TIMEOUT: 'Request timed out.',
  E_ABORTED: 'Request was aborted.',
  E_INSECURE_BROWSER: 'The insecure option is only supported in Node.js runtimes.',
  E_LOGIN_FAILED: 'ZenTao login failed.',
  E_INVALID_LOGIN_RESPONSE: 'Invalid ZenTao login response.',
  E_INVALID_ZENTAO_CONFIG: 'ZenTao configuration must be an object with a non-empty version.',
  E_INVALID_ZENTAO_VERSION: 'Invalid ZenTao version: {version}',
  E_UNSUPPORTED_ZENTAO_VERSION: 'Action {action} does not support ZenTao {version}; minimum versions: {minVersion}',
  E_INVALID_PROFILE: 'Invalid ZenTao profile.',
  E_NO_PROFILE: 'No ZenTao profile is configured.',
  E_PROFILE_NOT_FOUND: 'ZenTao profile not found: {profileKey}',
  E_PROFILE_STORAGE_INVALID: 'ZenTao profile storage must be a JSON object with a profiles array and an optional currentProfile string.',
  E_PROFILE_STORAGE_UNAVAILABLE: 'ZenTao profile storage is unavailable in this runtime.',
  E_INVALID_MODULE: 'Unknown module: {module}',
  E_INVALID_ACTION: 'Unknown action: {module}-{action}',
  E_INVALID_MODULE_DEFINITION: 'Invalid module definition.',
  E_INVALID_ACTION_DEFINITION: 'Invalid module action definition.',
  E_INDETERMINATE_ACTION_METHOD: 'Cannot infer HTTP method for action "{action}" from type "{type}"; specify "method" explicitly.',
  E_INDETERMINATE_ACTION_RESULT_TYPE: 'Cannot infer result type for action "{action}" from type "{type}"; specify "resultType" explicitly.',
  E_MISSING_PARAM: 'Missing required parameter: {param}',
  E_INVALID_PARAM: 'Invalid value for parameter {param}: {value}',
  E_INVALID_REQUEST_NAME: 'Request name must use the form "moduleName", "moduleName/methodName", or "moduleName/<objectID>".',
  E_API_FAILED: 'ZenTao API returned failure: {message}',
  E_PAGINATION_INCOMPLETE: 'Incomplete pagination for {action} at page {page}: {reason}',
  E_UPLOAD_PATH_UNSUPPORTED: 'Local file paths are not supported in browser runtimes. Pass a File or Blob instead.',
  E_UPLOAD_FILE_NOT_FOUND: 'Upload file not found: {path}',
  E_UPLOAD_FILE_READ_FAILED: 'Failed to read upload file: {path}',
  E_UPLOAD_FILE_TOO_LARGE: 'Upload file is {size} bytes and exceeds the {limit} byte limit.',
  E_INVALID_UPLOAD_SOURCE: 'Invalid upload source for field: {field}',
  E_FILE_RESOLVE_FAILED: 'Failed to resolve HTML file reference: {path}',
  E_FILE_REFERENCE_MISMATCH: 'The returned file does not match the requested attachment or document image.',
  E_FILE_SAVE_UNCONFIRMED: 'The server did not confirm the object save for this upload batch.',
  E_FILE_SESSION_CHANGED: 'The client login changed during the image upload batch.',
  E_FILE_UPLOAD_FAILED: 'The file upload response does not contain a valid file ID.',
} as const;

/** SDK 已知错误码，对应 {@link ERRORS} 的 key。 */
export type ErrorCode = keyof typeof ERRORS;

/** 仅配置获取失败可选择跳过；取消、版本错误和持久化错误仍须抛出。 @internal */
export function isZentaoConfigFetchError(error: unknown): boolean {
  return error instanceof ZentaoError && (
    error.code === 'E_HTTP_ERROR' || error.code === 'E_NETWORK_ERROR'
    || error.code === 'E_TIMEOUT' || error.code === 'E_INVALID_ZENTAO_CONFIG'
  );
}

/** @internal Normalize transport failures, including failures while consuming a response body. */
export function asTransportError(error: unknown, signal?: AbortSignal, timedOut = false): ZentaoError {
  if (signal?.aborted) return new ZentaoError(timedOut ? 'E_TIMEOUT' : 'E_ABORTED', undefined, error);
  if (error instanceof ZentaoError) return error;
  if (error instanceof DOMException && error.name === 'AbortError') return new ZentaoError('E_ABORTED', undefined, error);
  return new ZentaoError('E_NETWORK_ERROR', { message: (error as Error | null)?.message ?? String(error) }, error);
}

/**
 * SDK 统一错误类型。
 *
 * 所有可预期错误（参数缺失、HTTP/网络/超时、登录失败、profile 异常等）都通过
 * `ZentaoError` 抛出并携带稳定 {@link ErrorCode}，方便调用方按 `code` 区分处理。
 * 错误消息默认来自 {@link ERRORS} 中的模板，并支持占位符替换。
 */
export class ZentaoError extends Error {
  /** 错误码，对应 {@link ERRORS} 的 key；用于稳定地区分错误类型。 */
  readonly code: ErrorCode;
  /** Template values, kept separate from message text and raw diagnostics. */
  declare readonly params: Readonly<Record<string, string | number>>;
  /** 附加上下文，例如 HTTP 响应详情、原始异常或失败的禅道响应原文。 */
  readonly details?: unknown;
  /** 高阶对象写请求失败时的写入判定，错误码和 details 保留其原有含义。 */
  declare readonly writeOutcome?: WriteOutcome;

  /**
   * 构造 SDK 错误实例。
   *
   * @param code - 错误码，必须是 {@link ERRORS} 中已声明的 key。
   * @param replacements - 可选的占位符替换值；遍历后会把 `{key}` 替换为字符串化的值。
   * @param details - 可选的附加上下文（HTTP 响应详情、原始异常等），保存到 {@link ZentaoError.details | details}。
   */
  constructor(code: ErrorCode, replacements?: Record<string, string | number>, details?: unknown) {
    let message: string = ERRORS[code];
    if (replacements) {
      for (const [key, value] of Object.entries(replacements)) {
        message = message.replaceAll(`{${key}}`, String(value));
      }
    }
    super(message);
    Object.defineProperty(this, 'params', { value: Object.freeze({ ...replacements }), enumerable: false });
    this.name = 'ZentaoError';
    this.code = code;
    this.details = details;
  }
}
