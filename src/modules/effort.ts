import { getWriteAttempt, trackWrite } from '../client/write-attempt.js';
import { ZentaoError } from '../misc/errors.js';
import { getGlobalOptions } from '../misc/global-options.js';
import { parseZentaoVersion } from '../misc/zentao-version.js';
import { positiveID } from '../request/write-outcome.js';
import { sortData } from '../utils/data.js';
import { isRecord } from '../utils/object.js';
import { parseRequestData } from './resolve.js';
import type { ModuleActionRequest, ModuleActionRequestCallback, ModuleDefinition } from '../types/index.js';

export const taskEffortVersions = ['22.0', 'biz12.7.1', 'max8.0', 'ipd5.0'];
const taskRoute = { path: '/tasks/{taskID}/recordWorkhour', pathParams: { taskID: '任务 ID' } };
const editPath = '/tasks/{effortID}/editEffort';
const properties = {
  date: { type: 'string', format: 'date', description: '工作日期，YYYY-MM-DD，不能晚于今天' },
  work: { type: 'string', description: '工作内容，商业版本必填' },
  consumed: { type: 'number', description: '本次消耗工时，须大于 0' },
  left: { type: 'number', minimum: 0, description: '预计剩余工时，填 0 可能使任务完成' },
};
const entry = { type: 'object', properties, required: ['date', 'consumed', 'left'] };

function routeID(command: ModuleActionRequest, key: 'taskID' | 'effortID'): number {
  const id = positiveID(command.params[key] ?? command.params.id);
  if (!id || id !== command.id) {
    throw new ZentaoError('E_INVALID_PARAM', { param: key, value: String(command.params[key] ?? command.id) });
  }
  return id;
}

// 空串、布尔值和数组经过通用数值转换后可能变为 0，不能因此意外完成任务。
function singleEntry(command: ModuleActionRequest) {
  const data = parseRequestData(command.params.data);
  for (const field of ['consumed', 'left']) {
    const value = data && Object.hasOwn(data, field) ? data[field] : command.params[field];
    if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) {
      throw new ZentaoError('E_INVALID_PARAM', { param: field, value: 'expected a number' });
    }
  }
  return command.data;
}

function validateEntry(row: unknown) {
  if (!isRecord(row)) throw new ZentaoError('E_INVALID_PARAM', { param: 'efforts', value: 'expected an object' });
  if (typeof row.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) {
    throw new ZentaoError('E_INVALID_PARAM', { param: 'date', value: String(row.date) });
  }
  if (row.work !== undefined && typeof row.work !== 'string') {
    throw new ZentaoError('E_INVALID_PARAM', { param: 'work', value: 'expected a string' });
  }
  for (const field of ['consumed', 'left'] as const) {
    const value = row[field];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (field === 'consumed' && value === 0)) {
      throw new ZentaoError('E_INVALID_PARAM', { param: field, value: String(value) });
    }
  }
  return row;
}

// recordWorkhour 按 date 的下标读取四列数据，单条记录也要传数组。
async function prepareCreate(command: ModuleActionRequest) {
  const taskID = routeID(command, 'taskID');
  const entries = command.action.name === 'create' ? [singleEntry(command)] : command.data?.efforts;
  if (!Array.isArray(entries) || !entries.length) {
    throw new ZentaoError('E_INVALID_PARAM', { param: 'efforts', value: 'expected a non-empty array' });
  }
  const rows = Array.from(entries, validateEntry);
  return {
    query: { taskID },
    data: {
      date: rows.map(row => row.date), work: rows.map(row => row.work ?? ''),
      consumed: rows.map(row => row.consumed), left: rows.map(row => row.left),
    },
  };
}

function activeEffort(value: unknown, taskID: number) {
  return isRecord(value) && value.objectType === 'task' && positiveID(value.objectID) === taskID
    && positiveID(value.id) && Number(value.deleted) === 0;
}

function effortList(data: unknown, params: Record<string, unknown>) {
  if (!isRecord(data) || data.status === 'fail') return undefined;
  const taskID = positiveID(params.taskID ?? params.id);
  if (!taskID || !isRecord(data.task) || positiveID(data.task.id) !== taskID
    || (!Array.isArray(data.efforts) && !isRecord(data.efforts))) {
    throw new ZentaoError('E_API_FAILED', { message: 'Invalid task in effort/list.' });
  }
  const rows = Object.values(data.efforts);
  if (!rows.every(row => activeEffort(row, taskID))) {
    throw new ZentaoError('E_API_FAILED', { message: 'Unexpected record in effort/list.' });
  }
  if (Array.isArray(data.efforts)) return rows;
  // JSON 对象中的整数键会按 ID 升序枚举，恢复服务端的工时排序。
  const order = params.orderBy ?? 'id_desc';
  if (order === 'date_desc' || order === 'date_asc') return sortData(rows, [order, order === 'date_desc' ? 'id_desc' : 'id_asc']);
  return order === 'id_asc' ? rows : rows.reverse();
}

type JsonRequest = (info: Parameters<ModuleActionRequestCallback>[0], headers?: HeadersInit) => Promise<unknown>;

/** 通过任务工时控制器读取和维护工时记录。 */
export function effortModule(requestJSON: JsonRequest) {
  const minVersion = taskEffortVersions;
  const read: ModuleActionRequestCallback = async info => {
    const raw = await requestJSON(info);
    if (info.options.raw || (isRecord(raw) && raw.status === 'fail')) return raw;
    const taskID = isRecord(raw) && isRecord(raw.task) && Number(raw.task.deleted) !== 1 && positiveID(raw.task.id);
    if (!taskID || !isRecord(raw.effort) || !activeEffort(raw.effort, taskID)
      || positiveID(raw.effort.id) !== info.request.id) {
      return { status: 'fail', message: 'Expected an active task effort for the requested ID.' };
    }
    return raw;
  };

  // editEffort 也能返回已删除或非任务的日志。写前核对一次，部分更新复用 autoFill 已验证的详情。
  const write: ModuleActionRequestCallback = async info => {
    const command = info.request;
    if (command.action.type === 'delete' || !(info.options.autoFill ?? getGlobalOptions().autoFill)) {
      const attempt = getWriteAttempt(info);
      if (attempt) attempt.phase = 'preparing';
      const current = await read({
        ...info, body: undefined, options: { ...info.options, raw: false },
        request: {
          ...command, path: editPath.replace('{effortID}', String(command.id)), query: { effortID: command.id },
          action: { ...command.action, method: 'get', name: 'get' },
        },
      });
      if (!isRecord(current) || current.status === 'fail') {
        throw new ZentaoError('E_API_FAILED', { message: 'Cannot verify an active task effort.' }, current);
      }
      // Biz 12.7.1 的 deleteWorkhour 返回剩余工时字符串触发 PHP TypeError。
      // 用日志模块的删除入口重算任务工时。from=list 要求返回 JSON，不重试删除。
      if (command.action.type === 'delete' && info.version) {
        const { edition, parts } = parseZentaoVersion(info.version);
        if (edition === 'biz' && parts[0] === 12) {
          const request = { ...command, path: '/efforts/' + command.id, query: { ...command.query, from: 'list' } };
          return requestJSON(trackWrite({ ...info, request }, attempt));
        }
      }
    }
    return requestJSON(info);
  };

  const byID = {
    minVersion, pathParams: { effortID: '工时记录 ID' },
    beforeRequest: async (command: ModuleActionRequest) => {
      if (command.action.type === 'update') validateEntry(singleEntry(command));
      const effortID = routeID(command, 'effortID');
      return { query: command.action.type === 'delete' ? { effortID, confirm: 'yes' } : { effortID } };
    },
  };
  const create = {
    ...taskRoute, minVersion, resultType: 'text', resultGetter: 'message', request: requestJSON, beforeRequest: prepareCreate,
  } as const;
  return {
    name: 'effort', display: '任务工时',
    description: '查看和维护任务的工时记录。登记、编辑和删除会由禅道重算任务消耗、剩余工时及状态。',
    actions: [
      {
        ...taskRoute, minVersion, name: 'list', display: '获取任务的工时列表', type: 'list', resultType: 'list',
        description: '返回任务的全部有效记录，不分页。account、date、consumed、left、work 分别为账号、工作日期、本次消耗、预计剩余和工作内容。',
        params: [{
          name: 'orderBy', type: 'string', description: '排序方式，默认 id_desc',
          options: [
            { value: 'id_desc', label: 'ID 降序' }, { value: 'id_asc', label: 'ID 升序' },
            { value: 'date_desc', label: '日期降序' }, { value: 'date_asc', label: '日期升序' },
          ],
        }],
        beforeRequest: async command => ({ query: { ...command.query, taskID: routeID(command, 'taskID') } }),
        // 部分版本的工时表单直接读取 HTTP_REFERER，缺少该请求头时会返回 HTTP 500。
        request: info => requestJSON(info, { Referer: info.client.siteUrl + '/' }),
        resultGetter: effortList,
      },
      {
        ...byID, name: 'get', display: '获取工时详情', type: 'get', resultType: 'object', path: editPath,
        resultGetter: 'effort', request: read,
      },
      {
        ...create, name: 'create', display: '登记任务工时', type: 'create',
        description: '提交单条工时，保存后通过 effort/list 查询记录 ID。',
        requestBody: { required: true, schema: entry },
      },
      {
        ...create, name: 'batchCreate', display: '批量登记同一任务的工时', type: 'action',
        requestBody: {
          required: true,
          schema: {
            type: 'object', required: ['efforts'],
            properties: {
              efforts: {
                type: 'array', minItems: 1, items: entry,
                description: '按登记顺序传入工时对象数组，每项包含 date、work、consumed 和 left。',
              },
            },
          },
        },
      },
      {
        ...byID, name: 'update', display: '编辑工时', type: 'update', resultType: 'text', path: editPath,
        description: '仅修改部分字段时请启用 autoFill。历史记录的剩余工时与任务当前剩余工时可能不同。',
        requestBody: { required: true, schema: { ...entry, required: [...entry.required, 'work'] } },
        resultGetter: 'message', request: write,
      },
      {
        ...byID, name: 'delete', display: '删除工时', type: 'delete', resultType: 'text', path: '/tasks/{effortID}/deleteWorkhour',
        description: '删除最后一条工时可能使任务恢复为未开始。Biz 12.7.1 使用日志删除权限，删除后任务可能仍为进行中。', resultGetter: 'message', request: write,
      },
    ],
  } as const satisfies ModuleDefinition;
}

export type EffortAction = ReturnType<typeof effortModule>['actions'][number];
