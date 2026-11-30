import { extractPager, extractResult } from '../modules/resolve.js';
import { resolveResultObjectType } from '../modules/result-object-type.js';
import type { ModuleActionRequest, ProcessListOptions, RequestProcessOptions, ResponseData } from '../types/index.js';
import { processData } from '../utils/data.js';
import { isRecord } from '../utils/object.js';
import { pagerNumber, type PageCursor } from './pagination.js';
import type { FileReceipt } from './write-outcome.js';

export function stringifyMessage(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (value === undefined) return undefined;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function extractApiCode(record: Record<string, unknown>): string | number | undefined {
  for (const key of ['code', 'errorCode', 'errno']) {
    const value = record[key];
    if (typeof value === 'string' || typeof value === 'number') return value;
  }
  return undefined;
}

/** 判断本次调用是否携带了需要本地处理列表的选项。 */
function hasListProcessing(options: ProcessListOptions): boolean {
  return Boolean(
    options.convert ||
    (options.filter && options.filter.length > 0) ||
    (options.search && options.search.length > 0) ||
    options.sort ||
    options.limit ||
    (options.pick && options.pick.length > 0),
  );
}

/**
 * 对归一化后的业务数据应用本地处理（转换 → 过滤 → 搜索 → 排序 → 限制数量 → 摘取）。
 *
 * - 对象列表：交由 {@link processData} 完整处理。
 * - 基本类型数组：仅 `limit` 生效（按数量截断），避免破坏原始元素。
 * - 单条对象：应用 `convertSingle`，再应用 `pick`。
 * - 其他形态原样返回。
 */
function applyProcessing(data: unknown, options: RequestProcessOptions): unknown {
  if (data instanceof ArrayBuffer) return data;
  if (Array.isArray(data)) {
    if (!hasListProcessing(options)) return data;
    if (data.every(isRecord)) {
      // List converters run as methods of this options object. Keep request-only fields out of their receiver.
      return processData(data, {
        convert: options.convert,
        filter: options.filter,
        search: options.search,
        searchFields: options.searchFields,
        sort: options.sort,
        limit: options.limit,
        pick: options.pick,
      });
    }
    // 非对象数组（如 ID 列表）只能按数量截断，其余处理不适用。
    const limit = Number(options.limit);
    return Number.isFinite(limit) && limit >= 0 ? data.slice(0, Math.floor(limit)) : data;
  }
  if (isRecord(data) && (options.convertSingle || (options.pick && options.pick.length > 0))) {
    return processData(data, { convert: options.convertSingle, pick: options.pick });
  }
  return data;
}

function attachResultObjectType<T>(response: ResponseData<T>, command: ModuleActionRequest): ResponseData<T> {
  if (response.status === 'success') {
    const type = resolveResultObjectType(command.action.resultObjectType, command.params, response.data);
    if (type !== undefined) response.resultObjectType = type;
  }
  return response;
}

/** 将禅道原始响应归一化为稳定的 ResponseData 结构。 */
export function normalizeResponse<T>(
  command: ModuleActionRequest,
  raw: unknown,
  options: RequestProcessOptions,
  rejected: boolean,
  cursor?: PageCursor,
  fileReceipt?: FileReceipt,
): ResponseData<T> {
  // A bare upload ID uses the same result processing as an object receipt.
  if (fileReceipt?.id && !isRecord(raw) && !command.action.resultGetter) raw = { id: fileReceipt.id };
  if (!isRecord(raw)) {
    return attachResultObjectType({ status: 'success', data: raw as T }, command);
  }

  const record = raw;
  const status = rejected || record.status === 'fail' ? 'fail' : 'success';
  let source = extractResult(command.action, record, command.params, options);
  if (fileReceipt?.id && !command.action.resultGetter) {
    const fields = isRecord(source) ? source : {};
    if (fields.id !== fileReceipt.id || (fileReceipt.url && fields.url !== fileReceipt.url)) {
      source = { ...fields, id: fileReceipt.id, ...(fileReceipt.url && { url: fileReceipt.url }) };
    }
  }
  if (cursor) cursor.rowCount = Array.isArray(source) ? source.length : undefined;
  const data = applyProcessing(source, options);
  const rawMessage = fileReceipt ? fileReceipt.message : record.message;

  const toNumber = cursor ? pagerNumber : Number;
  const pager = extractPager(command.action, record, command.params, options, toNumber);
  const response: ResponseData<T> = {
    status,
    message: stringifyMessage(rawMessage),
    data: data as T,
    pager: pager ? {
      total: toNumber(pager.recTotal),
      page: toNumber(pager.pageID),
      recPerPage: toNumber(pager.recPerPage),
    } : undefined,
  };
  if (rawMessage !== undefined && typeof rawMessage !== 'string') {
    response.rawMessage = rawMessage;
  }
  const apiCode = extractApiCode(record);
  if (apiCode !== undefined) response.apiCode = apiCode;
  if (status === 'fail') response.raw = record;
  return attachResultObjectType(response, command);
}
