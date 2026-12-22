import { ZentaoError } from '../misc/errors.js';
import { getGlobalOptions } from '../misc/global-options.js';
import { assertSupportedVersion, BIZ_12_7_1_MINIMUMS as minVersion, parseZentaoVersion, supportsZentaoVersion } from '../misc/zentao-version.js';
import { classifyWriteReceipt, positiveID } from '../request/write-outcome.js';
import { getWriteAttempt, trackWrite } from '../client/write-attempt.js';
import { isRecord } from '../utils/object.js';
import { sortData } from '../utils/data.js';
import type { ModuleActionRequest, ModuleActionRequestCallback, ModuleDefinition, SortExpr } from '../types/index.js';

const aclVersions = ['23.1', 'biz14.1', 'max9.1', 'ipd6.1'];
export const supportsCaselibAcl = (version: string) => supportsZentaoVersion(parseZentaoVersion(version), aclVersions);
const menu = '/caselibs/ajaxGetDropMenu';
const menuQuery = { libID: 0, module: 'caselib', method: 'browse' };
const libID = { name: 'libID', type: 'number', required: true, description: '用例库 ID' } as const;
const library = {
  path: '/caselibs/{libID}',
  pathParams: { libID: '用例库 ID' },
  // API v2 自动填的是 caselibID，控制器实际读取 libID。
  beforeRequest: async ({ id, params }: ModuleActionRequest) => {
    const libID = requiredID('libID', id);
    for (const key of ['id', 'caselibID', 'libID']) {
      if (params[key] !== undefined && positiveID(params[key]) !== libID) {
        throw new ZentaoError('E_INVALID_PARAM', { param: key, value: String(params[key]) });
      }
    }
    return { query: { libID } };
  },
};
const libraryFields = {
  name: { type: 'string', description: '用例库名称' },
  desc: { type: 'string', description: '用例库描述 (HTML)' },
  acl: { type: 'string', description: '访问控制，open 公开，private 私有。私有库需 23.1、Biz 14.1、Max 9.1 或 IPD 6.1 起。' },
  whitelist: { type: 'array', items: { type: 'string' }, description: '私有库白名单账号' },
};
const strings = { type: 'array', items: { type: 'string' } };
const caseFields = {
  title: { type: 'string', description: '用例标题' },
  type: { type: 'string', description: '用例类型，如 feature' },
  module: { type: 'integer', description: '库内模块 ID，根模块为 0' },
  pri: { type: 'integer', description: '优先级' },
  precondition: { type: 'string', description: '前置条件' },
  keywords: { type: 'string', description: '关键词' },
  stage: { ...strings, description: '适用阶段' },
};
const stepFields = {
  steps: { ...strings, description: '步骤描述数组' },
  expects: { ...strings, description: '与步骤一一对应的预期结果数组' },
  stepType: { ...strings, description: '步骤类型数组，默认均为 step。group 表示分组，紧随其后的 item 为子步骤，分组的预期结果请填空字符串。' },
};
const required = ['title', 'type'];

function requiredID(param: string, value: unknown): number {
  const id = positiveID(value);
  if (!id) throw new ZentaoError('E_INVALID_PARAM', { param, value: String(value) });
  return id;
}

function pairs(value: unknown) {
  if (!isRecord(value) && !Array.isArray(value)) return undefined;
  return Object.entries(value).map(([id, name]) => ({ id: Number(id), name }));
}

function caseSteps(fields: Record<string, unknown>, prefix = '') {
  const steps = stringList(fields.steps, prefix + 'steps');
  const expects = stringList(fields.expects, prefix + 'expects');
  if (fields.expects !== undefined && expects.length !== steps.length) {
    throw new ZentaoError('E_INVALID_PARAM', { param: prefix + 'expects', value: 'expected one result per step' });
  }
  // 22.2 保存每一步时直接读取同下标的类型。缺失时可能只写入第一步，随后返回空响应。
  const stepType = fields.stepType === undefined ? steps.map(() => 'step') : stringList(fields.stepType, prefix + 'stepType');
  if (stepType.length !== steps.length || !stepType.every(type => ['step', 'group', 'item'].includes(type))) {
    throw new ZentaoError('E_INVALID_PARAM', { param: prefix + 'stepType', value: 'expected one step, group or item per step' });
  }
  let root = 0;
  let child = 0;
  const numbers = stepType.map((type, i) => {
    if (type === 'item') {
      if (!i || stepType[i - 1] === 'step') throw new ZentaoError('E_INVALID_PARAM', { param: prefix + 'stepType', value: 'item requires a group' });
      return root + '.' + ++child;
    }
    if (type === 'group' && (stepType[i + 1] !== 'item' || expects[i])) {
      throw new ZentaoError('E_INVALID_PARAM', { param: prefix + 'stepType', value: 'group requires items and an empty result' });
    }
    child = 0;
    return String(++root);
  });
  return { steps, expects, stepType, numbers };
}

function caseBody(lib: number, fields: Record<string, unknown>, values = caseSteps(fields)) {
  const { steps, expects, stepType, numbers } = values;
  if (!steps.length) return { ...fields, lib };
  if (!stepType.includes('group')) return { ...fields, lib, steps, expects, stepType };
  // 服务端按键里的点号确定层级。前导零防止 JS 把顶层数字键提前排序。
  const column = (items: string[]) => Object.fromEntries(numbers.map((key, i) => ['0' + key, items[i] ?? '']));
  return { ...fields, lib, steps: column(steps), expects: column(expects), stepType: column(stepType) };
}

type RequestInfo = Parameters<ModuleActionRequestCallback>[0];

async function visibleLibraries({ client, timeout, insecure, actionAssistant, signal }: RequestInfo) {
  const raw = await client.get(menu, { query: menuQuery, timeout, insecure, actionAssistant, signal });
  return isRecord(raw) && raw.status === 'success' ? pairs(raw.libraries) : undefined;
}

// 22.2 会接受已删除的库 ID，并把新增用例写入该库。每次批量写入只检查一次。
async function checkLibrary(info: RequestInfo) {
  const write = getWriteAttempt(info);
  if (write) write.phase = 'preparing';
  const id = requiredID('libID', info.request.query?.libID);
  if (!(await visibleLibraries(info))?.some(item => item.id === id)) {
    throw new ZentaoError('E_API_FAILED', { message: 'Cannot verify an accessible case library.' });
  }
}

function saveLibrary(requestJSON: ModuleActionRequestCallback): ModuleActionRequestCallback {
  return async info => {
    const { options, version, request } = info;
    const write = getWriteAttempt(info);
    if (write) write.phase = 'preparing';
    const acl = request.data?.acl;
    if (acl !== undefined && acl !== 'open' && acl !== 'private') {
      throw new ZentaoError('E_INVALID_PARAM', { param: 'acl', value: String(acl) });
    }
    // 旧版会忽略私有设置并公开建库。新版编辑时省略 acl 则会把私有库改为公开。
    if (acl === 'private') assertSupportedVersion(version ?? null, aclVersions, 'caselib/' + request.action.name + '.acl');
    if (request.action.type === 'update') {
      if (acl === undefined && version && supportsCaselibAcl(version)) throw new ZentaoError('E_MISSING_PARAM', { param: 'acl' });
      if (!(options.autoFill ?? getGlobalOptions().autoFill)) await checkLibrary(info);
      return requestJSON(info);
    }

    // 部分版本成功创建库时只有 HTTP 200 空响应。仅认领本次请求后新增、名称唯一匹配的库，不重发 POST。
    const name = String(request.data?.name ?? '').trim();
    const before = options.raw ? undefined : await visibleLibraries(info);
    const response = await requestJSON(info);
    if (!isRecord(response) || response.httpStatus !== 200 || response.responseText !== '') return response;
    if (options.raw) return undefined;
    if (before && name && !before.some(item => item.name === name)) {
      if (write) write.outcome = 'unknown';
      const matches = (await visibleLibraries(info))?.filter(item => item.name === name);
      const id = matches?.length === 1 && positiveID(matches[0].id);
      if (id && !before.some(item => item.id === id)) {
        if (write) write.outcome = 'confirmed';
        return { status: 'success', id };
      }
    }
    return { ...response, message: 'Empty caselib/create response. Check caselib/list before retrying.' };
  };
}

function browseCases(data: unknown, params: Record<string, unknown>) {
  if (!isRecord(data) || data.status === 'fail') return undefined;
  if (Number(data.libID) !== Number(params.libID)) {
    throw new ZentaoError('E_API_FAILED', { message: 'Unexpected library in caselib/browse.' });
  }
  if (Array.isArray(data.cases)) return data.cases;
  if (!isRecord(data.cases)) return undefined;
  // PHP 按用例 ID 返回对象，JSON.parse 会把整数键重新按升序枚举。
  const rows = Object.values(data.cases);
  if (!rows.every(isRecord)) throw new ZentaoError('E_API_FAILED', { message: 'Invalid caselib/browse cases.' });
  const order = String(data.orderBy ?? params.orderBy ?? 'id_desc').split(',').map(field => field.trim());
  return sortData(rows, order.filter((field): field is SortExpr => /^\w+_(asc|desc)$/i.test(field)));
}

function batchBody(importing: boolean) {
  const properties = importing ? { ...caseFields, ...stepFields } : caseFields;
  return {
    required: true,
    schema: {
      type: 'object', required: ['cases'],
      properties: {
        cases: {
          type: 'array', minItems: 1, items: { type: 'object', required, properties },
          description: importing
            ? '用例对象数组。每项必填 title、type，可选 module、pri、precondition、keywords、stage、steps、expects、stepType。步骤和预期分别传字符串数组。'
            : '用例对象数组。每项必填 title、type，可选 module、pri、precondition、keywords、stage。带步骤请使用 import。',
        },
      },
    },
  };
}

function stringList(value: unknown, param: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(item => typeof item === 'string')) {
    throw new ZentaoError('E_INVALID_PARAM', { param, value: 'expected an array of strings' });
  }
  return value;
}

// 先校验所有行。只提取新增用例需要的字段，忽略旧用例 ID 和其他库的 lib。
function batchRows({ action, data }: ModuleActionRequest) {
  const importing = action.name === 'import';
  const cases = data?.cases;
  if (!Array.isArray(cases) || !cases.length) throw new ZentaoError('E_INVALID_PARAM', { param: 'cases', value: 'expected a non-empty array' });
  return Array.from(cases, (row, index) => {
    const param = 'cases[' + index + ']';
    if (!isRecord(row) || required.some(field => typeof row[field] !== 'string' || !row[field].trim())) {
      throw new ZentaoError('E_INVALID_PARAM', { param, value: 'expected title and type' });
    }
    if (!importing && (row.steps !== undefined || row.expects !== undefined || row.stepType !== undefined)) {
      throw new ZentaoError('E_INVALID_PARAM', { param, value: 'use caselib/import for steps' });
    }
    return {
      title: row.title, type: row.type, module: row.module ?? 0, pri: row.pri ?? 3,
      precondition: row.precondition ?? '', keywords: row.keywords ?? '',
      stage: stringList(row.stage, param + '.stage'), stepData: caseSteps(row, param + '.'),
    };
  });
}

function batchColumns(rows: ReturnType<typeof batchRows>) {
  return {
    title: rows.map(row => row.title), type: rows.map(row => row.type),
    module: rows.map(row => row.module), pri: rows.map(row => row.pri),
    precondition: rows.map(row => row.precondition), keywords: rows.map(row => row.keywords),
    stage: rows.map(row => row.stage),
  };
}

function importCases(requestJSON: ModuleActionRequestCallback): ModuleActionRequestCallback {
  return async info => {
    const write = getWriteAttempt(info);
    if (write) write.phase = 'preparing';
    const id = requiredID('libID', info.request.query?.libID);
    const rows = batchRows(info.request);
    await checkLibrary(info);
    if (info.version && parseZentaoVersion(info.version).edition) {
      const lines = (field: 'steps' | 'expects') => rows.map(({ stepData }) =>
        stepData[field].map((line, index) => stepData.numbers[index] + '. ' + line).join('\n'));
      const body = {
        ...batchColumns(rows), lib: rows.map(() => id), insert: 1, isEndPage: 1,
        steps: lines('steps'), expects: lines('expects'),
      };
      return requestJSON(trackWrite({ ...info, body }, write));
    }

    // 开源版 showImport 依赖网页上传会话。逐条创建能保留步骤，失败时停止，绝不重发。
    const request = { ...info.request, path: '/caselibs/createCase' };
    let receipt: unknown;
    for (const [index, { stepData, ...row }] of rows.entries()) {
      try {
        receipt = await requestJSON(trackWrite({ ...info, request, body: caseBody(id, row, stepData) }, write));
      } catch (error) {
        if (!index) throw error;
        if (write) write.outcome = 'unknown';
        if (!(error instanceof ZentaoError)) throw error;
        throw new ZentaoError(error.code, error.params, {
          ...(isRecord(error.details) ? error.details : { cause: error.details }), confirmed: index, total: rows.length,
        });
      }
      const outcome = classifyWriteReceipt(receipt);
      if (outcome === 'confirmed') continue;
      if (!index && outcome === 'rejected') return receipt;
      if (write) write.outcome = 'unknown';
      const message = 'caselib/import: ' + index + ' of ' + rows.length + ' confirmed. Check caselib/browse before retrying.';
      return { status: 'fail', message, confirmed: index, total: rows.length, receipt };
    }
    return receipt;
  };
}

/** API v2 路由可直接调用的用例库操作，尚未收录在 OpenAPI 中。 */
export function caselibModule(requestJSON: ModuleActionRequestCallback) {
  const common = { minVersion, request: requestJSON };
  const save = saveLibrary(requestJSON);
  const write: ModuleActionRequestCallback = async info => {
    await checkLibrary(info);
    return requestJSON(info);
  };
  const read: ModuleActionRequestCallback = async info => {
    const raw = await requestJSON(info);
    if (info.options.raw || (isRecord(raw) && raw.status === 'fail')) return raw;
    const { action, id, query } = info.request;
    if (isRecord(raw)) {
      // 详情可能返回跳转提示或同表的测试套件，模块选项也可能指向默认库。
      if (action.name === 'get' && isRecord(raw.lib) && positiveID(raw.lib.id) === id && raw.lib.type === 'library'
        && Number(raw.lib.product) === 0 && Number(raw.lib.deleted) === 0) return raw;
      if (action.name === 'modules' && positiveID(raw.libID) === query?.libID) return raw;
      if (action.name === 'viewCase' && isRecord(raw.testcase) && positiveID(raw.testcase.id) === query?.caseID
        && positiveID(raw.testcase.lib) && Number(raw.testcase.product) === 0 && Number(raw.testcase.deleted) === 0) return raw;
    }
    return { status: 'fail', message: 'Unexpected case library or case in caselib/' + action.name + '.' };
  };
  const inLibrary = {
    ...common, params: [libID],
    beforeRequest: async ({ query }: ModuleActionRequest) => ({ query: { ...query, libID: requiredID('libID', query?.libID) } }),
  };
  return {
    name: 'caselib', display: '用例库',
    description: '管理独立于产品的用例库。库内用例可用 testcase/update 编辑、testcase/delete 删除。',
    actions: [
      {
        ...common, name: 'list', display: '获取可访问的用例库', type: 'list', resultType: 'list', path: menu,
        description: '返回当前账号可见的全部用例库 ID 和名称，不分页。',
        beforeRequest: async () => ({ query: { ...menuQuery } }),
        resultGetter: data => isRecord(data) ? pairs(data.libraries) : undefined,
      },
      {
        ...library, minVersion, request: read, name: 'get', display: '获取用例库详情', type: 'get', resultType: 'object', resultGetter: 'lib',
      },
      {
        name: 'create', minVersion, display: '创建用例库', type: 'create', resultType: 'object', path: '/caselibs',
        description: '服务端返回空响应时，通过创建前后的可见库列表核对新增 ID。若无法确认，请先查询列表再决定是否重试。',
        requestBody: { required: true, schema: { type: 'object', required: ['name'], properties: libraryFields } },
        request: save,
      },
      {
        ...library, minVersion, request: save, name: 'update', display: '编辑用例库', type: 'update', resultType: 'text', resultGetter: 'message',
        description: '仅修改部分字段时请启用 autoFill，保留原描述、访问控制和白名单。支持私有库的版本需提供 acl 或启用 autoFill。',
        requestBody: { required: true, schema: { type: 'object', required: ['name'], properties: libraryFields } },
      },
      {
        ...library, minVersion, request: write, name: 'delete', display: '删除用例库', type: 'delete', resultType: 'text', resultGetter: 'message',
      },
      {
        ...inLibrary, name: 'browse', display: '浏览库内用例', type: 'list', resultType: 'list', resultObjectType: 'testcase',
        path: '/caselibs/browse', resultGetter: browseCases, pagerGetter: 'pager',
        params: [
          libID,
          { name: 'browseType', type: 'string', description: '浏览类型，如 all、byModule 或 bySearch' },
          { name: 'param', type: 'number', description: '模块 ID 或搜索条件 ID' },
          { name: 'orderBy', type: 'string', description: '排序方式，如 id_desc' },
          { name: 'pageID', type: 'number', description: '页码' },
          { name: 'recPerPage', type: 'number', description: '每页条数' },
        ],
      },
      {
        ...inLibrary, request: read, name: 'modules', display: '获取库内模块选项', type: 'list', resultType: 'list', resultObjectType: 'module',
        path: '/caselibs/createCase', method: 'get', description: '返回可选模块的 ID 和路径，根模块 ID 为 0。需库内建用例权限。',
        resultGetter: data => isRecord(data) ? pairs(data.moduleOptionMenu) : undefined,
      },
      {
        minVersion, request: read, name: 'viewCase', display: '获取库内用例详情', type: 'get', resultType: 'object', resultObjectType: 'testcase',
        path: '/caselibs/viewCase', resultGetter: 'testcase',
        beforeRequest: async ({ query }) => ({ query: { ...query, caseID: requiredID('caseID', query?.caseID) } }),
        params: [
          { name: 'caseID', type: 'number', required: true, description: '用例 ID' },
          { name: 'version', type: 'number', description: '用例版本，默认最新' },
        ],
      },
      {
        ...inLibrary, request: write, name: 'createCase', display: '创建库内用例', type: 'action', resultType: 'text',
        path: '/caselibs/createCase', resultGetter: 'message',
        description: '保存后可通过 browse 查询用例 ID。',
        requestBody: {
          required: true,
          schema: {
            type: 'object', required,
            properties: {
              ...caseFields, ...stepFields,
              reviewer: { type: 'string', description: '评审人账号' },
            },
          },
        },
        beforeRequest: async ({ query, data }) => ({ data: caseBody(requiredID('libID', query?.libID), data!) }),
      },
      {
        ...inLibrary, request: write, name: 'batchCreateCase', display: '批量创建库内用例', type: 'action', resultType: 'text',
        path: '/caselibs/batchCreateCase', resultGetter: 'message', requestBody: batchBody(false),
        beforeRequest: async command => ({
          query: { libID: requiredID('libID', command.query?.libID) }, data: batchColumns(batchRows(command)),
        }),
      },
      {
        ...inLibrary, name: 'import', display: '导入结构化用例', type: 'action', resultType: 'text',
        description: '只新增用例。请先把文件内容转换为 cases 数组。开源版逐条创建，失败时停止，请先通过 browse 核对已保存的用例。',
        path: '/caselibs/showImport', resultGetter: 'message', requestBody: batchBody(true), request: importCases(requestJSON),
      },
    ],
  } as const satisfies ModuleDefinition;
}

export type CaselibAction = ReturnType<typeof caselibModule>['actions'][number];
