import { extendModuleAction, defineModules, defineModuleActions } from './define.js';
import { caselibModule } from './caselib.js';
import { effortModule } from './effort.js';
import { extractResult } from './resolve.js';
import { snapshotToMarkdown } from '../utils/doc-helper/markdown.js';
import { documentImageUrls } from '../utils/html.js';
import { isRecord } from '../utils/object.js';
import type { request as moduleRequest } from '../request/index.js';
import { classifyWriteReceipt, positiveID } from '../request/write-outcome.js';
import { assertListPage, pagerNumber } from '../request/pagination.js';
import { getWriteAttempt, trackWrite } from '../client/write-attempt.js';
import { captureFileSession } from '../client/index.js';
import { asTransportError, ZentaoError } from '../misc/errors.js';
import { BIZ_12_7_1_MINIMUMS, parseZentaoVersion, supportsZentaoVersion, VERSION_23_MINIMUMS } from '../misc/zentao-version.js';
import type { HttpMethod, ModuleActionRequest, ModuleActionRequestCallback } from '../types/index.js';

/** 这些内置接口要求 JSON，不能把 HTTP 200 的 PHP/SQL 错误文本视为成功。 */
const requestJSON = async (info: Parameters<ModuleActionRequestCallback>[0], headers?: HeadersInit): Promise<unknown> => {
  const { request: command, body, bodyType, client, timeout, insecure, actionAssistant } = info;
  const write = getWriteAttempt(info);
  if (write) write.phase = 'dispatching';
  const response = await client.request(command.path, trackWrite({
    method: command.action.method!.toUpperCase() as HttpMethod,
    query: command.query, body, bodyType, timeout, insecure, actionAssistant, responseType: 'response',
    ...(headers && { headers }),
    ...(info.signal && { signal: info.signal }),
  } as const, write));
  let responseText: string;
  try {
    responseText = await response.text();
  } catch (error) {
    if (info.signal?.aborted) throw asTransportError(error, info.signal);
    if (!write) throw error;
    throw (write.responseBodyError ?? asTransportError)(error);
  }
  try {
    return JSON.parse(responseText);
  } catch {
    return {
      status: 'fail',
      message: `Invalid JSON response from ${command.module}/${command.action.name}.`,
      httpStatus: response.status,
      responseText,
    };
  }
};

function fileBase64(buffer: ArrayBuffer): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(buffer).toString('base64');
  const bytes = new Uint8Array(buffer);
  // Keep btoa input bounded and align chunks to triples so only the last chunk needs padding.
  const size = 3 * 8192;
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += size) {
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + size))));
  }
  return chunks.join('');
}

const requestFileRead: ModuleActionRequestCallback = async info => {
  const { request: command, client, version, timeout, insecure, actionAssistant, signal } = info;
  const stream = command.query?.stream;
  if (stream !== 0 && stream !== 1 && stream !== '0' && stream !== '1') {
    throw new ZentaoError('E_INVALID_PARAM', { param: 'stream', value: String(stream) });
  }
  const transport = { method: 'GET' as const, timeout, insecure, actionAssistant, ...(signal && { signal }) };
  const responseType = info.responseType ?? (stream === 1 || stream === '1' ? 'text' : 'arrayBuffer');
  if (!version || supportsZentaoVersion(parseZentaoVersion(version), VERSION_23_MINIMUMS)) {
    return client.request(command.path, { ...transport, query: command.query, responseType });
  }

  // 22.5–22.7 only serve raw bytes. A 200 JSON reply can report success even when access was denied.
  const path = command.path.replace(/\/read$/, '/download');
  const response = await client.request(path, { ...transport, responseType: 'response' });
  const disposition = response.headers.get('content-disposition') ?? '';
  // Cross-origin browsers may hide Content-Disposition. Only accept an unambiguous file type without it.
  const type = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (!/^attachment(?:\s*;|$)/i.test(disposition) && type !== 'application/octet-stream' && !type?.startsWith('image/')) {
    await response.body?.cancel().catch(() => {});
    throw new ZentaoError('E_API_FAILED', { message: 'Expected an attachment from file/download.' });
  }
  if (responseType === 'response') return response;
  let buffer: ArrayBuffer;
  try {
    if (responseType === 'blob') return await response.blob();
    buffer = await response.arrayBuffer();
  } catch (error) {
    // Only the client timeout can abort this private body when the caller's signal is still active.
    if (!signal?.aborted && error instanceof DOMException && error.name === 'AbortError') {
      throw new ZentaoError('E_TIMEOUT', undefined, error);
    }
    throw asTransportError(error, signal);
  }
  return responseType === 'text' ? fileBase64(buffer) : buffer;
};

/** The product picker consumes the full set, including options after an all-exclusive page. */
const requestProductWorkflowOptions: ModuleActionRequestCallback = async info => {
  const groups: { id: number; name: string }[] = [];
  for (let pageID = 1; ; pageID++) {
    const query = { browseType: 'normal', orderBy: 'id_asc', recPerPage: 100, pageID };
    const page = await requestJSON({ ...info, request: { ...info.request, query } });
    if (info.options.raw || (isRecord(page) && page.status === 'fail')) return page;
    if (!isRecord(page) || page.status !== 'success' || !(isRecord(page.groups) || Array.isArray(page.groups))) {
      return { status: 'fail', message: (isRecord(page) && page.message) || 'Invalid product workflow response.' };
    }

    const rows: unknown[] = Object.values(page.groups);
    const pager = isRecord(page.pager) ? {
      page: pagerNumber(page.pager.pageID),
      recPerPage: pagerNumber(page.pager.recPerPage),
      total: pagerNumber(page.pager.recTotal),
    } : undefined;
    const batch = { status: 'success' as const, data: rows, pager };
    assertListPage('workflowgroup/productOptions', { pageID, rowCount: rows.length }, batch);

    for (const row of rows) {
      if (!isRecord(row) || row.status !== 'normal' || (row.exclusive !== 0 && row.exclusive !== '0')) continue;
      const id = positiveID(row.id);
      if (id && typeof row.name === 'string') groups.push({ id, name: row.name });
    }
    if (pageID * batch.pager.recPerPage >= batch.pager.total) return { status: 'success', groups };
  }
};

/** 代码库接口只有 status=success 才成功，表单校验还可能返回 result=fail。 */
const requestCoderJSON: ModuleActionRequestCallback = async info => {
  const response = await requestJSON(info);
  const write = getWriteAttempt(info);
  if (write) {
    const receipt = classifyWriteReceipt(response);
    write.outcome = receipt === 'confirmed' && !(isRecord(response) && response.status === 'success') ? 'unknown' : receipt;
  }
  if (info.options.raw || (isRecord(response) && response.status === 'success' && response.result !== 'fail')) return response;
  return isRecord(response)
    ? { ...response, status: 'fail' }
    : { status: 'fail', message: 'Invalid coder API response.', response };
};

/**
 * 内置覆盖 / 扩展定义。
 *
 * 这里集中存放对自动生成注册表（`./generated.ts`）的手工扩展：补充缺失的模块动作、
 * 修正个别动作的元数据，或登记 OpenAPI 尚未覆盖的自定义模块。
 *
 * 与「用户运行时调用 {@link defineModules}」不同，这里的定义会在模块加载时自动应用，
 * 并在 {@link resetModuleDefinitions} 重置后重新应用，因此它们等同于**内置定义**，
 * 会随 SDK 一起发布。
 *
 * 维护约定：
 * - 不要修改 `./generated.ts`（它由 `scripts/update-registry.ts` 自动生成）。
 *   能通过更新 OpenAPI 数据解决的，优先走生成流程；只有生成器无法表达的扩展才写在这里。
 * - 复用 {@link defineModules} / {@link defineModuleActions} 的语义：
 *   - {@link defineModuleActions}：为**已存在**的模块追加动作（同名替换、未知追加）。
 *   - {@link defineModules}：登记**新模块**，或对已存在模块做合并 / 整体替换（`replace`）。
 * - 写入会自动深克隆 + 深冻结，无需自己处理不可变性。
 *
 * @example 为已存在的 `bug` 模块补充一个自定义动作：
 * ```ts
 * defineModuleActions('bug', {
 *   name: 'assignTo',
 *   minVersion: ['22.0', 'biz13.0', 'max8.0', 'ipd5.0'],
 *   display: '指派 Bug',
 *   type: 'action',
 *   method: 'put',
 *   path: '/bugs/{bugID}/assignto',
 *   resultType: 'text',
 *   pathParams: { bugID: 'Bug ID' },
 *   requestBody: {
 *     required: true,
 *     schema: {
 *       assignedTo: { type: 'string', description: '指派给' },
 *       comment: { type: 'string', description: '备注' },
 *     },
 *   },
 * });
 * ```
 *
 * @example 登记一个 OpenAPI 未覆盖的新模块：
 * ```ts
 * defineModules({
 *   name: 'custom',
 *   display: '自定义模块',
 *   actions: [
 *     {
 *       name: 'list',
 *       minVersion: ['22.0', 'biz13.0', 'max8.0', 'ipd5.0'],
 *       type: 'list',
 *       method: 'get',
 *       path: '/customs',
 *       resultType: 'list',
 *       pagerGetter: 'pager',
 *       resultGetter: 'customs',
 *     },
 *   ],
 * });
 * ```
 *
 * @internal
 */
export function applyBuiltinOverrides(request: typeof moduleRequest): void {
  defineModules([caselibModule(requestJSON), effortModule(requestJSON)]);

  defineModules({
    name: 'setting',
    display: '系统设置',
    actions: [{
      name: 'workHours',
      minVersion: VERSION_23_MINIMUMS,
      display: '获取工时设置',
      description: 'dailyWorkHours 是每日可用工时，单位为小时。effortUnit 是工时展示单位，day 表示日，hour 表示小时。',
      type: 'get',
      method: 'get',
      path: '/settings/workhours',
      resultType: 'object',
      resultObjectType: null,
      resultGetter: { dailyWorkHours: 'dailyWorkHours', effortUnit: 'effortUnit' },
      request: requestJSON,
    }],
  });

  // 已纳入 OpenAPI 的接口仅保留 JSON 校验及兼容响应处理。
  for (const [moduleName, actionName] of [
    ['db', 'query'], ['db', 'tables'], ['db', 'table'],
    ['knowledgelib', 'list'], ['knowledge', 'list'],
    ['knowledge', 'embeddingsSearch'], ['knowledge', 'search'], ['knowledge', 'get'],
  ]) {
    extendModuleAction(moduleName, actionName, { request: requestJSON });
  }
  extendModuleAction('db', 'table', {
    resultGetter: data => isRecord(data) ? data.table ?? data : data,
  });

  // Page controls belong to the underlying route. The picker returns all eligible options.
  extendModuleAction('workflowgroup', 'productOptions', ({ params, pagerGetter, ...action }) => ({
    ...action, request: requestProductWorkflowOptions,
  }));

  // 代码库接口尚未纳入 OpenAPI，需部署对应 API 2.0 实现。
  const coderMinVersion = ['22.7', 'biz13.7', 'max8.7', 'ipd5.7'];
  defineModules([
    {
      name: 'space',
      display: '代码库空间',
      description: '需部署代码库 API 2.0 实现，仅返回当前用户可访问的未删除空间。',
      actions: [],
    },
    {
      name: 'repo',
      display: '代码库',
      description: '需部署代码库 API 2.0 实现，支持查询空间代码库和创建 GitFox 代码库。',
      actions: [],
    },
  ]);
  defineModuleActions('space', {
    name: 'list',
    minVersion: coderMinVersion,
    display: '获取代码库空间列表',
    description: '需 space.browse 权限，按空间 ID 降序排列；先按当前用户权限过滤，再分页。',
    type: 'list',
    method: 'get',
    path: '/spaces',
    resultType: 'list',
    resultGetter: 'spaces',
    pagerGetter: 'pager',
    request: requestCoderJSON,
    params: [
      { name: 'pageID', type: 'number', defaultValue: 1, description: '页码，从 1 开始的正整数' },
      { name: 'recPerPage', type: 'number', defaultValue: 20, description: '每页条数，范围 1～100' },
    ],
  });
  defineModuleActions('repo', [
    {
      name: 'list',
      minVersion: coderMinVersion,
      display: '获取空间下的代码库列表',
      description: '需 repo.maintain 权限及空间访问权限，独立授权空间另需空间内的 repo.maintain 权限。仅返回未删除、非导入中且当前用户可访问的代码库；url.http、url.ssh 可能缺省，克隆地址保持服务端原值。',
      type: 'list',
      method: 'get',
      path: '/spaces/{spaceID}/repos',
      pathParams: { spaceID: '代码库空间 ID，正整数' },
      resultType: 'list',
      resultGetter: 'repos',
      pagerGetter: 'pager',
      request: requestCoderJSON,
      params: [
        { name: 'pageID', type: 'number', defaultValue: 1, description: '页码，从 1 开始的正整数' },
        { name: 'recPerPage', type: 'number', defaultValue: 20, description: '每页条数，范围 1～100' },
        {
          name: 'orderBy',
          type: 'string',
          defaultValue: 'id_desc',
          description: '排序方式',
          options: [
            { value: 'id_asc', label: 'ID 升序' },
            { value: 'id_desc', label: 'ID 降序' },
            { value: 'name_asc', label: '名称升序' },
            { value: 'name_desc', label: '名称降序' },
          ],
        },
      ],
    },
    {
      name: 'create',
      minVersion: coderMinVersion,
      display: '创建代码库',
      description: '需配置 GitFox，具备 repo.createRepo 全局权限、空间及关联产品访问权限；私有空间或独立授权空间另需空间内的 repo.create 权限，独立授权空间还需 repo.createRepo 权限。以当前 Token 用户创建，默认 main 分支并初始化 README；返回 id，不返回克隆地址。超时或后续步骤失败时远端代码库可能已创建，重试前应查询目标空间核对。',
      type: 'create',
      method: 'post',
      path: '/repos',
      resultType: 'object',
      request: requestCoderJSON,
      requestBody: {
        required: true,
        mediaType: 'application/json',
        schema: {
          type: 'object',
          required: ['space', 'product', 'name'],
          example: { space: 10, product: [12], name: 'demo' },
          properties: {
            space: { type: 'integer', minimum: 1, description: '代码库空间 ID，使用 JSON 数字；字段名为 space' },
            product: {
              type: 'array',
              minItems: 1,
              items: { type: 'integer', minimum: 1 },
              description: '关联产品 ID 的非空正整数数组，例如 [12]；不接受字符串元素或逗号分隔字符串',
            },
            name: {
              type: 'string',
              minLength: 1,
              pattern: '^[A-Za-z_][A-Za-z0-9_.-]*$',
              description: '去除首尾空白后，以英文字母或下划线开头，后续仅允许英文字母、数字、下划线、连字符和点',
            },
            desc: { type: 'string', defaultValue: '', description: '代码库描述；可选字段使用默认值时应省略，不传 null' },
            acl: {
              type: 'string',
              defaultValue: 'open',
              options: [{ value: 'open', label: '公开' }, { value: 'private', label: '私有' }],
              description: '访问权限，private 时 members 必须非空',
            },
            members: {
              type: 'array',
              defaultValue: [],
              items: { type: 'string', minLength: 1 },
              description: '成员账号数组，账号须存在、未删除且未关闭；acl=private 时必填且非空，服务端自动加入当前创建者',
            },
          },
        },
      },
    },
  ]);
  defineModuleActions('product', {
    name: 'repos',
    minVersion: coderMinVersion,
    display: '获取产品关联的代码库列表',
    description: '需部署代码库 API 2.0 实现，具备 repo.browse 权限及产品访问权限。仅返回未删除、非导入中且当前用户可访问的代码库，不分页、不保证排序；url.http、url.ssh 可能缺省。产品不存在、已删除或不可访问时为业务失败。',
    type: 'list',
    method: 'get',
    path: '/products/{productID}/repos',
    pathParams: { productID: '产品 ID，正整数' },
    resultType: 'list',
    resultObjectType: 'repo',
    resultGetter: 'repos',
    request: requestCoderJSON,
  });
  defineModuleActions('my', {
    name: 'createSSH',
    minVersion: coderMinVersion,
    display: '添加我的 SSH 公钥',
    description: '需部署代码库 API 2.0 实现并配置 GitFox，将公钥添加到当前 Token 用户的 GitFox 账号，account 不能改变归属。成功仅返回 message，不返回密钥 ID；公钥错误保留在 rawMessage.publicKey 中。',
    type: 'action',
    method: 'post',
    path: '/my/sshkeys',
    resultType: 'text',
    resultGetter: 'message',
    request: requestCoderJSON,
    requestBody: {
      required: true,
      mediaType: 'application/json',
      schema: {
        type: 'object',
        required: ['name', 'publicKey'],
        example: { name: 'coder', publicKey: 'ssh-ed25519 <替换为完整公钥内容> coder' },
        properties: {
          name: { type: 'string', minLength: 1, pattern: '^[A-Za-z0-9_.$-]+$', description: '密钥名称，去除首尾空白后仅允许英文字母、数字、连字符、下划线、点和 $' },
          publicKey: { type: 'string', minLength: 1, description: '完整单行 SSH 公钥文本，去除首尾空白；支持 ssh-rsa、ecdsa-sha2-nistp256/384/521、ssh-ed25519、sk-ecdsa-sha2-nistp256@openssh.com、sk-ssh-ed25519@openssh.com 前缀，完整性及重复检查由 GitFox 处理' },
        },
      },
    },
  });

  for (const [moduleName, actionName] of [['product', 'create'], ['product', 'update'], ['feedback', 'close']]) {
    extendModuleAction(moduleName, actionName, { request: requestJSON });
  }

  extendModuleAction('task', 'update', {
    requestBody: {
      schema: {
        properties: {
          execution: { type: 'integer', format: 'int32', description: '目标执行 ID。目标执行须与任务同项目，且当前用户可访问原执行和目标执行。' },
        },
      },
    },
  });

  // Biz 12.7.1 已支持管理库内用例和登记任务工时，其他操作沿用原版本要求。
  for (const name of ['get', 'update', 'delete']) {
    extendModuleAction('testcase', name, { minVersion: BIZ_12_7_1_MINIMUMS });
  }
  extendModuleAction('task', 'get', { minVersion: BIZ_12_7_1_MINIMUMS });
  extendModuleAction('task', 'start', { minVersion: BIZ_12_7_1_MINIMUMS });
  // 完成表单接受 left，但服务端生成的完成日志仍会把剩余工时记为 0。
  extendModuleAction('task', 'finish', {
    minVersion: BIZ_12_7_1_MINIMUMS,
    requestBody: {
      schema: {
        properties: {
          left: { type: 'number', format: 'float', minimum: 0, description: '任务预计剩余工时。完成时自动生成的工时记录中剩余为 0。' },
        },
      },
    },
  });

  // 产品描述是字符串；仅修正该字段，保留上游 OpenAPI 数据和其他请求体字段。
  for (const actionName of ['create', 'update']) {
    extendModuleAction('product', actionName, (action) => {
      const properties = action.requestBody!.schema.properties as Record<string, Record<string, unknown>>;
      properties.desc.type = 'string';
      delete properties.desc.items;
      return action;
    });
  }

  const testtaskMinVersion = ['22.2', 'biz13.2', 'max8.2', 'ipd5.2'];
  const positiveIDArray = { type: 'array', minItems: 1, items: { type: 'integer', minimum: 1 } };
  function readIDArray(field: string, value: unknown): number[] {
    if (!Array.isArray(value) || !value.length) {
      throw new ZentaoError('E_INVALID_PARAM', { param: field, value: 'expected a non-empty array' });
    }
    return Array.from(value, item => {
      const id = positiveID(item);
      if (!id) throw new ZentaoError('E_INVALID_PARAM', { param: field, value: String(item) });
      return id;
    });
  }
  defineModuleActions('testtask', [
    {
      name: 'linkCase',
      display: '测试单关联用例',
      description: '按顺序配对用例 ID 和版本号。仅提交尚未关联的用例，重复关联会重建执行记录并重置指派人。',
      minVersion: testtaskMinVersion,
      type: 'action',
      method: 'post',
      path: '/testtasks/{testtaskID}/linkCase',
      pathParams: { testtaskID: '测试单 ID' },
      resultType: 'text',
      resultGetter: 'message',
      requestBody: {
        required: true,
        mediaType: 'application/json',
        schema: {
          type: 'object',
          required: ['case', 'version'],
          example: { case: [42, 53], version: [2, 1] },
          properties: {
            case: { ...positiveIDArray, description: '待关联的用例 ID 数组' },
            version: { ...positiveIDArray, description: '对应的用例版本号，长度和顺序须与 case 一致' },
          },
        },
      },
      beforeRequest: async ({ data }) => {
        const cases = readIDArray('case', data?.case);
        const versions = readIDArray('version', data?.version);
        if (cases.length !== versions.length) {
          throw new ZentaoError('E_INVALID_PARAM', { param: 'version', value: 'expected one version per case' });
        }
        return { data: { ...data, case: cases, version: versions } };
      },
      request: async info => {
        const response = await requestJSON(info);
        // linkCase returns its DAO errors in message with a success status, even after a partial write.
        if (isRecord(response) && response.status === 'success' && (isRecord(response.message) || Array.isArray(response.message))) {
          const write = getWriteAttempt(info);
          if (write) write.outcome = 'unknown';
          if (!info.options.raw) return { ...response, status: 'fail' };
        }
        return response;
      },
    },
    {
      name: 'batchAssign',
      display: '指派测试单用例执行人',
      description: '把本测试单中已关联的用例指派给指定账号，同一用例可以在不同测试单中分别指派。',
      minVersion: testtaskMinVersion,
      type: 'action',
      method: 'post',
      path: '/testtasks/{testtaskID}/batchAssign',
      pathParams: { testtaskID: '测试单 ID' },
      resultType: 'text',
      resultGetter: 'message',
      request: requestJSON,
      requestBody: {
        required: true,
        mediaType: 'application/json',
        schema: {
          type: 'object',
          required: ['caseIdList', 'assignedTo'],
          example: { caseIdList: [42], assignedTo: 'lisi' },
          properties: {
            caseIdList: { ...positiveIDArray, description: '本测试单已关联的用例 ID 数组' },
            assignedTo: { type: 'string', minLength: 1, description: '执行人账号' },
          },
        },
      },
      beforeRequest: async ({ data }) => {
        const cases = readIDArray('caseIdList', data?.caseIdList);
        if (typeof data?.assignedTo !== 'string' || !data.assignedTo.trim()) {
          throw new ZentaoError('E_INVALID_PARAM', { param: 'assignedTo', value: String(data?.assignedTo) });
        }
        return { data: { ...data, caseIdList: cases } };
      },
    },
  ]);

  // 创建执行时，需要添加产品字段
  extendModuleAction('execution', 'create', (action) => {
    const required = action.requestBody!.schema?.required;
    if(Array.isArray(required) && !required.includes('products')) {
      required.push('products');
    }
    return action;
  });

  const reviewResults = [
    { value: 'pass', label: '通过' }, { value: 'clarify', label: '有待明确' },
    { value: 'reject', label: '拒绝首版需求' }, { value: 'revert', label: '撤销变更' },
  ];
  defineModuleActions('story', [
    {
      name: 'submitReview',
      minVersion: ['22.0', 'biz13.0', 'max8.0', 'ipd5.0'],
      display: '提交研发需求评审',
      description: '将需求交给指定评审人。重新送审会替换当前版本的评审记录。',
      type: 'action',
      method: 'put',
      path: '/stories/{storyID}/submitReview',
      pathParams: { storyID: '研发需求 ID' },
      resultType: 'text',
      resultGetter: 'message',
      requestBody: {
        required: true,
        schema: {
          type: 'object', required: ['reviewer'], example: { reviewer: ['lisi'] },
          properties: {
            reviewer: { type: 'array', minItems: 1, items: { type: 'string' }, description: '评审人账号列表' },
          },
        },
      },
      beforeRequest: async ({ data }) => {
        const reviewers = data?.reviewer;
        if (!Array.isArray(reviewers) || !reviewers.length || !reviewers.every(value => typeof value === 'string' && value.trim())) {
          throw new ZentaoError('E_INVALID_PARAM', { param: 'reviewer', value: String(reviewers) });
        }
        return {};
      },
      request: requestJSON,
    },
    {
      name: 'review',
      minVersion: ['22.7', 'biz13.7', 'max8.7', 'ipd5.7'],
      display: '评审研发需求',
      description: '记录当前账号的评审结论。省略指派人、优先级或预计工时时，SDK 读取一次需求详情，保留缺省字段的现值。多人评审后可用 story/get 查询最终状态。',
      type: 'action',
      method: 'put',
      path: '/stories/{storyID}/review',
      pathParams: { storyID: '研发需求 ID' },
      resultType: 'text',
      requestBody: {
        required: true,
        schema: {
          type: 'object', required: ['result'], example: { result: 'pass', comment: '验收标准已确认' },
          properties: {
            result: { type: 'string', description: '评审结论', options: reviewResults },
            assignedTo: { type: 'string', description: '指派人账号' },
            pri: { type: 'integer', description: '优先级' },
            estimate: { type: 'number', description: '预计工时' },
            reviewedDate: { type: 'string', description: '评审时间，默认使用客户端当前本地时间（YYYY-MM-DD HH:mm:ss）' },
            closedReason: { type: 'string', description: '拒绝原因，result 为 reject 时必填' },
            duplicateStory: { type: 'integer', description: '重复的需求 ID，closedReason 为 duplicate 时必填' },
            comment: { type: 'string', description: '评审意见' },
          },
        },
      },
      beforeRequest: async ({ data }) => {
        if (!reviewResults.some(option => option.value === data?.result)) {
          throw new ZentaoError('E_INVALID_PARAM', { param: 'result', value: String(data?.result) });
        }
        if (data?.result === 'reject') {
          if (!data.closedReason) throw new ZentaoError('E_MISSING_PARAM', { param: 'closedReason' });
          if (data.closedReason === 'duplicate' && !positiveID(data.duplicateStory)) {
            throw new ZentaoError('E_INVALID_PARAM', { param: 'duplicateStory', value: String(data.duplicateStory) });
          }
        }
        return {};
      },
      request: async info => {
        const { request: command, client, timeout, insecure, actionAssistant, options } = info;
        const write = getWriteAttempt(info);
        if (write) write.phase = 'preparing';
        const data = { ...(info.body as Record<string, unknown>) };
        const missing = ['assignedTo', 'pri', 'estimate'].filter(field => data[field] === undefined);
        if (missing.length) {
          const checkSession = data.uid === undefined ? undefined : client[captureFileSession]();
          const response = await request('story/get', { id: command.id }, {
            client, timeout, insecure, actionAssistant, throwOnFail: true,
            forceRefreshConfig: options.forceRefreshConfig,
            skipVersionCheckOnConfigError: options.skipVersionCheckOnConfigError,
          });
          checkSession?.();
          const current = response.data;
          if (!isRecord(current) || missing.some(field => current[field] == null)) {
            throw new ZentaoError('E_API_FAILED', { message: 'Story details are missing required review fields.' });
          }
          for (const field of missing) data[field] = current[field];
        }
        if (data.reviewedDate === undefined) {
          const now = new Date();
          const localTime = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
          data.reviewedDate = localTime.toISOString().slice(0, 19).replace('T', ' ');
        }
        return requestJSON(trackWrite({ ...info, body: data }, write));
      },
    },
  ]);

  const storyPlan = { type: 'integer', description: '所属计划', format: 'int32' };
  extendModuleAction('story', 'update', (action) => {
    const properties = action.requestBody!.schema?.properties as Record<string, unknown>;
    if (properties) properties.plan ??= storyPlan;

    // 修改 category 字段类型为 string
    if (properties && properties.category) {
      properties.category = {
        type: 'string',
        description: '类别',
      };
    }
    return action;
  });

  // Older servers read productID from the query. Keep the resolved value in the body too.
  function copyProductIDToQuery({ data, query }: ModuleActionRequest) {
    if (data?.productID === undefined) return {};
    return { query: { ...query, productID: data.productID } };
  }

  // 需求创建和变更时，根据评审人决定是否进入评审流程。
  ['story', 'requirement', 'epic'].forEach((moduleName) => {
    ['create', 'change'].forEach((actionName) => {
      extendModuleAction(moduleName, actionName, (action) => {
        const schema = action.requestBody!.schema as {
          properties: Record<string, unknown>;
          required?: string[];
        };
        const creatingStory = moduleName === 'story' && actionName === 'create';
        if (creatingStory) schema.properties.plan ??= storyPlan;

        // 补齐 requirement/change 的评审人字段，并允许未传评审人时执行回调。
        schema.properties.reviewer ??= {
          type: 'array',
          items: { type: 'string' },
        };
        (schema.properties.reviewer! as { description?: string }).description = '评审人员，如果无需评审则不传';
        if (schema.required) {
          schema.required = schema.required.filter(name => name !== 'reviewer');
        }
        action.beforeRequest = async command => {
          const { data = {} } = command;
          const hasReviewer = Array.isArray(data.reviewer)
            && data.reviewer.some(reviewer => typeof reviewer === 'string' && reviewer.trim() !== '');
          if (hasReviewer) {
            data.status = 'reviewing';
          } else {
            data.needNotReview = '1';
            if (!data.status) {
              data.status = 'active';
            }
          }
          if (creatingStory) return { data, ...copyProductIDToQuery(command) };
          return { data };
        };
        return action;
      });
    });
  });

  // 兼容原有单分支参数。编辑表单实际读取 branch 数组，显式指定主分支 0 也应覆盖预读值。
  extendModuleAction('productplan', 'update', {
    beforeRequest: async ({ data }) => data?.branchID == null ? {} : { data: { ...data, branch: [data.branchID] } },
  });

  // confirmClose 是控制器参数，留在 JSON body 中会被误当成反馈表字段。
  extendModuleAction('feedback', 'close', {
    beforeRequest: async (command) => {
      const data = { ...command.data };
      const query = { ...command.query };
      if (Object.hasOwn(data, 'confirmClose')) {
        query.confirmClose = data.confirmClose;
        delete data.confirmClose;
      }
      return { data, query };
    },
  });

  extendModuleAction('bug', 'create', {
    requestBody: { schema: { properties: { deadline: { type: 'string', description: '截止日期' } } } },
    beforeRequest: async command => copyProductIDToQuery(command),
  });

  // 确认表单会重置缺省字段；仅补齐可写字段，不回传详情中的其他属性。
  extendModuleAction('bug', 'confirm', {
    request: async info => {
      const { request: command, body, client, timeout, insecure, actionAssistant, options } = info;
      const write = getWriteAttempt(info);
      if (write) write.phase = 'preparing';
      const data = { ...(body as Record<string, unknown>) };
      const fields = ['status', 'assignedTo', 'type', 'pri', 'deadline', 'mailto'];
      const missing = fields.filter(field => data[field] === undefined);
      if (missing.length) {
        const checkSession = data.uid === undefined ? undefined : client[captureFileSession]();
        const response = await request('bug/get', { id: command.id }, {
          client, timeout, insecure, actionAssistant, throwOnFail: true,
          forceRefreshConfig: options.forceRefreshConfig,
          skipVersionCheckOnConfigError: options.skipVersionCheckOnConfigError,
        });
        checkSession?.();
        const current = response.data;
        if (!isRecord(current) || missing.some(field => current[field] === undefined)) {
          throw new ZentaoError('E_API_FAILED', { message: 'Bug details are incomplete; confirmation was not sent.' });
        }
        for (const field of missing) {
          data[field] = field === 'mailto' && typeof current[field] === 'string'
            ? current[field].split(',').filter(Boolean)
            : current[field];
        }
      }
      if (typeof data.status !== 'string' || !data.status.trim()) {
        throw new ZentaoError('E_INVALID_PARAM', { param: 'status', value: String(data.status) });
      }
      // 已关闭 Bug 的指派人是特殊标记，API 会把它当成账号校验，需调用方明确指定。
      if (data.assignedTo === 'closed') {
        throw new ZentaoError('E_INVALID_PARAM', { param: 'assignedTo', value: 'closed' });
      }
      return requestJSON(trackWrite({ ...info, body: data }, write));
    },
  });

  // 只在创建时默认公开，编辑时不能用默认值覆盖已有访问权限。
  ['product', 'execution'].forEach(moduleName => {
    extendModuleAction(moduleName, 'create', (action) => {
      const properties = action.requestBody!.schema?.properties as Record<string, Record<string, unknown>>;
      if(properties.acl && properties.acl.defaultValue === undefined) {
        properties.acl.defaultValue = 'open';
      }
      return action;
    });
  });

  // execution/create 补充 OpenAPI 尚未声明的里程碑字段
  extendModuleAction('execution', 'create', (action) => {
    const properties = action.requestBody!.schema?.properties as Record<string, unknown>;
    if(properties) {
      if (!properties.milestone) {
        properties.milestone = {
          type: 'integer',
          description: '是否里程碑(0 否| 1 是)',
          format: 'int32'
        };
      }
    }
    return action;
  });

  // 为 task/create|update 补充 parent 字段（创建子任务）
  ['create', 'update'].forEach((actionName) => {
    extendModuleAction('task', actionName, (action) => {
      const properties = action.requestBody?.schema?.properties as Record<string, Record<string, unknown>>;
      if (properties && !properties.parent) {
        properties.parent = {
          type: 'integer',
          description: '父任务',
          format: 'int32',
        };
      }
      return action;
    });
  });

  defineModuleActions('my', {
    name: 'profile',
    minVersion: VERSION_23_MINIMUMS,
    display: '获取当前用户基础资料',
    description: '返回当前 Token 用户的 id、dept、account、realname、nickname、avatar、role、type；avatar 可为空字符串或 null。',
    type: 'get',
    method: 'get',
    path: '/my/profile',
    resultType: 'object',
    resultObjectType: 'user',
    resultGetter: 'user',
    request: requestJSON,
  });
  defineModuleActions('file', [
    {
      name: 'get',
      minVersion: ['22.5', 'biz13.5', 'max8.5', 'ipd5.5'],
      display: '获取附件信息',
      description: '查询附件元数据；fileID 支持数字 ID 或既有 Base64 编码 gid。读取文件内容请使用 file/read。',
      type: 'get',
      method: 'get',
      path: '/files/{fileID}',
      pathParams: { fileID: '附件 ID 或 Base64 编码 gid' },
      params: [
        { name: 'objectType', type: 'string', description: '按 GID 查询时优先匹配的所属对象类型' },
        { name: 'objectID', type: 'number', description: '按 GID 查询时优先匹配的所属对象 ID，仍需核对返回的文件归属' },
      ],
      resultType: 'object',
      resultGetter: 'file',
      // Base64 中的 +、/ 必须保持为路径参数的一部分。
      beforeRequest: async ({ path }) => ({ path: `/files/${encodeURIComponent(path.slice('/files/'.length))}` }),
      request: requestJSON,
    },
    {
      name: 'read',
      minVersion: ['22.5', 'biz14.0', 'max9.0', 'ipd6.0'],
      display: '读取附件内容',
      description: '开源版 22.5～22.7 通过 /files/{fileID}/download 读取，23.0 起使用 /files/{fileID}/read。默认返回 ArrayBuffer，stream=1 返回 Base64 字符串。大文件可使用 readFile 的 responseType: response 获取流。',
      type: 'get',
      method: 'get',
      path: '/files/{fileID}/read',
      pathParams: { fileID: '附件数字 ID' },
      resultType: 'object',
      resultObjectType: null,
      resultGetter: data => data,
      params: [{
        name: 'stream',
        type: 'number',
        defaultValue: 0,
        description: '返回格式',
        options: [{ value: 0, label: '原始文件内容' }, { value: 1, label: 'Base64 文本' }],
      }],
      request: requestFileRead,
    },
  ]);

  // 附件可不关联业务对象，创建和更新时均不强制关联参数。
  ['create', 'update'].forEach((actionName) => {
    extendModuleAction('file', actionName, (action) => {
      if (action.requestBody) {
        const schema = action.requestBody.schema as {
          properties: Record<string, Record<string, unknown>>;
          required?: string[];
        };
        if (schema.required) {
          schema.required = schema.required.filter(name => name !== 'objectType' && name !== 'objectID');
        }
        for (const name of ['objectType', 'objectID']) {
          if (schema.properties[name]) schema.properties[name].required = false;
        }
        // OpenAPI 的本地文件路径入参仍需转换为 multipart/form-data。
        if (actionName === 'create') {
          action.requestBody.mediaType = 'multipart/form-data';
          if (schema.properties.file) schema.properties.file.format = 'binary';
          schema.properties.extra = {
            type: 'string',
            defaultValue: 'editor',
            description: '附件标记，默认 editor（文档编辑器图片），23.0 / biz14.0 / max9.0 / ipd6.0 起支持；显式空字符串用于普通附件，其他值由服务端按空字符串处理',
            options: [{ value: '', label: '普通附件' }, { value: 'editor', label: '文档编辑器图片' }],
          };
        }
      }
      return action;
    });
  });

  // 服务端先按字符串检查 parent 的 m_ 目录前缀，数字文档 ID 和根目录 0 也需转成字符串。
  extendModuleAction('doc', 'update', {
    beforeRequest: async ({ data }) => typeof data?.parent === 'number'
      ? { data: { ...data, parent: String(data.parent) } }
      : {},
  });

  // 获取文档详情时支持将文档原始 JSON 内容转换为 Markdown
  extendModuleAction('doc', 'get', (action) => {
    const oldGetter = action.resultGetter;
    action.resultGetter = (data, params, options = {}) => {
      const result = oldGetter
        ? extractResult({ ...action, resultGetter: oldGetter }, data as Record<string, unknown>, params, options)
        : ((data as Record<string, unknown>).doc ?? data);
      if (!isRecord(result)) return result;

      const pick = options.pick;
      const pickAll = !pick?.length;
      const wantsContent = pickAll || pick.includes('content');
      const wantsRawContent = pickAll || pick.includes('rawContent');
      if (!wantsContent && !wantsRawContent) return result;

      const originalContent = result.content;
      try {
        if (wantsRawContent && (result.rawContent === undefined || result.rawContent === '')) {
          result.rawContent = originalContent;
        }
        if (wantsContent && result.contentType === 'doc') {
          const html = result.html;
          let images: Map<string, string> | undefined;
          result.content = snapshotToMarkdown(originalContent as string, {
            resolveAssetUrl(sourceId, _block, kind) {
              if (kind !== 'image' || typeof html !== 'string') return;
              images ??= documentImageUrls(html);
              return images.get(sourceId);
            },
          });
        }
      } catch {
        // HTML、纯文本和无法识别的快照保持服务端原始字段不变。
      }
      return result;
    };
    return action;
  });

  // 定义获取需求层级操作
  defineModuleActions('story', {
    name: 'getGrades',
    minVersion: ['22.5', 'biz13.5', 'max8.5', 'ipd5.5'],
    display: '获取需求层级选项',
    type: 'list',
    method: 'get',
    path: '/storygrades',
    resultType: 'list',
    resultObjectType: 'storygrade',
    resultGetter: 'grades',
  });

  // 需求创建时支持设置需求层级
  extendModuleAction('story', 'create', (action) => {
    const properties = action.requestBody!.schema?.properties as Record<string, unknown>;
    if(properties && !properties.grade) {
      properties.grade = {
        type: 'integer',
        description: '需求层级，可用的需求层级可以通过 story-getGrades 操作获取',
      };
    }
    return action;
  });

  // 创建和修改任务时，任务类型字段
  ['create', 'update'].forEach((actionName) => {
    extendModuleAction('task', actionName, (action) => {
      const properties = action.requestBody!.schema?.properties as Record<string, unknown>;
      if(properties && !properties.type) {
        properties.type = {
          type: 'string',
          description: '任务类型（枚举：design 设计 | devel 开发 | request 需求 | test 测试 | study 研究 | discuss 讨论 | ui 界面 | affair 事务 | misc 其他）',
        };
      }
      return action;
    });
  });
}
