import type { ZentaoClient } from '../client/index.js';
import type { ActionAssistant, ClientRequestBodyType, ClientResponseType, HttpMethod } from './client.js';
import type { RequestOptions, RequestProcessOptions } from './options.js';
import type { Pager } from './response.js';

/** 模块动作类型：基础 CRUD 或自定义动作。 */
export type ModuleActionType = 'list' | 'get' | 'create' | 'update' | 'delete' | 'action';
/** 模块动作使用的 HTTP 方法；兼容生成定义中的小写方法。 */
export type ModuleActionMethod = HttpMethod | Lowercase<HttpMethod>;
/** 模块动作名称，允许除基础动作外的自定义名称。 */
export type ModuleActionName = ModuleActionType | (string & {});
/** 模块动作参数可选项。 */
export type ModuleActionParamOption = { readonly value: unknown; readonly label: string };

/** 模块动作参数角色。 */
export type ModuleActionParamRole = 'query' | 'path' | 'body';

/** 模块动作的查询参数定义。 */
export interface ModuleActionParam {
  /** 参数名称。 */
  name: string;
  /** 参数角色。 */
  role?: ModuleActionParamRole;
  /** 参数说明。 */
  description?: string;
  /** 是否必填。 */
  required?: boolean;
  /** 未显式传入时使用的默认值。 */
  defaultValue?: unknown;
  /** 参数值类型，用于基础类型转换。 */
  type?: 'string' | 'number' | 'boolean' | 'array' | 'object';
  /** 文本内容格式。 */
  textType?: 'text' | 'html' | 'markdown';
  /** OpenAPI schema format，例如 `binary` 或 `int32`。 */
  format?: string;
  /** OpenAPI 查询参数序列化样式，例如 `deepObject`。 */
  style?: string;
  /** OpenAPI 查询参数是否展开序列化。 */
  explode?: boolean;
  /** 参数可选值。 */
  options?: readonly ModuleActionParamOption[];
}

/** 模块动作结果形态。 */
export type ModuleActionResultType = 'text' | 'object' | 'list';
/**
 * 返回业务对象的 SDK 资源类型，或从调用参数读取类型的可序列化规则。
 * `null` 表示没有统一对象类型；类型名称不要求是已注册的模块名。
 */
export type ModuleActionResultObjectType =
  | string
  | {
      /** 从 `beforeRequest` 执行后的 `params[param]` 读取非空字符串。 */
      readonly param: string;
      /** 参数值到 SDK 类型名的映射；未命中时保留原值。 */
      readonly map?: Readonly<Record<string, string>>;
    }
  | null;
/** 列表分页信息别名。 */
export type ListPagerInfo = Pager;

/** 高阶请求支持的请求体媒体类型。 */
export type ModuleActionRequestMediaType =
  | 'application/json'
  | 'multipart/form-data'
  | 'application/x-www-form-urlencoded';

/** 模块动作请求体定义。 */
export interface ModuleActionRequestBody {
  /** 请求体类型。 */
  type?: 'object' | 'string';
  /** 请求体是否必填。 */
  required?: boolean;
  /** 请求体媒体类型；省略时按 `application/json` 处理。 */
  mediaType?: ModuleActionRequestMediaType;
  /** OpenAPI 风格 schema，用于从 params 组装 body。 */
  schema: Readonly<Record<string, unknown>>;
  /** 请求体示例。 */
  example?: unknown;
}

/** 模块动作响应定义。 */
export interface ModuleActionResponse {
  /** 响应说明。 */
  description?: string;
  /** 响应 schema。 */
  schema: Readonly<Record<string, unknown>>;
  /** 响应示例。 */
  example?: unknown;
}

/** 从原始响应中提取分页字段时使用的字段映射，值为原始响应中的字段路径（支持 `a.b` 嵌套）。 */
export interface ModuleActionPagerGetterMap {
  /** 当前页码字段路径。 */
  pageID: string;
  /** 每页记录数字段路径。 */
  recPerPage: string;
  /** 总记录数字段路径。 */
  recTotal: string;
}

/**
 * 从原始响应中重映射业务数据字段的映射表。
 * 键为输出字段名，值为原始响应中的字段路径（支持 `a.b` 嵌套）。
 */
export type ModuleActionResultFieldMap = Readonly<Record<string, string>>;

/**
 * 从原始响应中提取数据时使用的函数形态。
 * @param data 原始响应对象。
 * @param params 触发本次请求的原始调用参数。
 * @param options 本次请求的数据处理选项；直接调用 getter 时可以省略。
 */
export type ModuleActionGetterFn<T, O = RequestProcessOptions> = (
  data: unknown,
  params: Record<string, unknown>,
  options?: O,
) => T;

/**
 * 请求发送前的回调，在版本检查、autoFill 和参数解析完成后、请求体准备前调用。
 * 可直接修改本次请求，或返回 `path`、`query`、`data`、`params`、`id` 的部分字段作为补丁。
 * 返回值浅合并到解析后的请求描述中，同名字段以返回值为准；对象字段整体替换。
 * 合并后的请求用于请求体准备、请求发送和响应处理，不会重新执行版本检查、autoFill 或参数解析。
 * 回调抛出或拒绝时终止本次请求，错误原样传递。
 */
export type ModuleActionBeforeRequestCallback = (
  request: ModuleActionRequest,
) => Promise<Partial<Omit<ModuleActionRequest, 'module' | 'action'>>>;

/**
 * 自定义动作的请求发送逻辑，在版本检查、参数解析和请求体准备完成后调用。
 * 返回原始响应数据，后续按动作定义提取结果、分页并应用请求选项。
 * 默认原样传递回调抛出的异常。需要附加附件批次或警告时，SDK 为当前请求创建异常，并通过 `cause` 保留原异常。
 */
export type ModuleActionRequestCallback = (info: {
  /** 解析后的路径、查询参数、请求体数据及动作定义。 */
  request: ModuleActionRequest;
  /** 本次请求用于版本检查的禅道版本。跳过检查时为 null。 */
  version?: string | null;
  /** 准备好的请求体，例如 JSON 对象或上传用的 FormData。 */
  body: unknown;
  /** 请求体序列化方式，可直接传给客户端。 */
  bodyType?: ClientRequestBodyType;
  /** 本次请求的超时选项，未指定时回落到全局选项。 */
  timeout?: number;
  /** 本次请求的 TLS 选项，未指定时回落到全局选项。 */
  insecure?: boolean;
  /** 操作辅助工具标记，未指定时回落到全局选项；需传给客户端及回调内部的后续请求。 */
  actionAssistant?: ActionAssistant;
  /** 复合文件读取期间的取消信号，传给客户端可及时终止当前请求。 */
  signal?: AbortSignal;
  /** readFile 为 file/read 指定的客户端响应格式。 */
  responseType?: ClientResponseType;
  /** 本次调用选定的客户端。 */
  client: ZentaoClient;
  /** 调用方传入的原始请求选项。 */
  options: RequestOptions;
}) => Promise<unknown>;

/** 禅道模块中的单个 API 动作定义。 */
export interface ModuleAction {
  /** 动作名称，例如 `list`、`get`、`close`。 */
  name: ModuleActionName;
  /** 各系列支持的最低禅道正式版本，例如 `['22.0', 'biz13.0', 'max8.0', 'ipd5.0']`；不能为空或重复系列，未列出的系列不支持。 */
  minVersion: readonly string[];
  /** 动作类型，决定高阶 request 的路径/参数解析策略，并在 `method`、`resultType` 省略时作为推导依据。 */
  type: ModuleActionType;
  /** 面向用户展示的动作名称。 */
  display?: string;
  /** 动作说明。 */
  description?: string;
  /**
   * HTTP 方法；省略时按 {@link type} 自动推导：
   * `list`/`get` → `GET`、`create`/`action` → `POST`、`update` → `PUT`、`delete` → `DELETE`。
   * 当 `type` 无法推导出方法时抛出 `E_INDETERMINATE_ACTION_METHOD`。
   */
  method?: ModuleActionMethod;
  /** API 路径模板，可包含 `{productID}` 等路径参数。 */
  path: string;
  /** 路径参数定义；字符串为说明，对象可携带默认值和可选项。 */
  pathParams?: Readonly<Record<string, string | Omit<ModuleActionParam, 'name'>>>;
  /** 查询参数定义。 */
  params?: readonly ModuleActionParam[];
  /** 请求体定义。 */
  requestBody?: ModuleActionRequestBody;
  /**
   * 结果形态；省略时按 {@link type} 自动推导：
   * `list` → `list`、`get`/`create`/`update` → `object`、`delete`/`action` → `text`。
   * 当 `type` 无法推导出结果形态时抛出 `E_INDETERMINATE_ACTION_RESULT_TYPE`。
   */
  resultType?: ModuleActionResultType;
  /**
   * 返回的业务对象类型。省略时，`object` / `list` 在注册时补齐为所属模块名，其他形态补齐为 `null`。
   * 显式 `null` 禁用默认推导，适用于状态响应、混合列表或没有业务对象的结果。
   * 返回实体或 `{id}` 的动作可声明类型，包括 `resultType: 'text'` 的动作。
   */
  resultObjectType?: ModuleActionResultObjectType;
  /**
   * 从原始响应中提取分页信息的位置或函数：
   * 字符串为字段路径（支持 `a.b` 嵌套）、对象为字段映射、函数则接收原始响应与调用参数。
   */
  pagerGetter?: string | ModuleActionPagerGetterMap | ModuleActionGetterFn<ListPagerInfo>;
  /**
   * 从原始响应中提取业务数据的位置或函数：
   * 字符串为字段路径（支持 `a.b` 嵌套）、对象为字段映射、函数则接收原始响应与调用参数。
   */
  resultGetter?: string | ModuleActionResultFieldMap | ModuleActionGetterFn<unknown>;

  /** 请求体准备前执行的回调，可修改解析后的请求并返回请求描述的部分字段作为补丁。 */
  beforeRequest?: ModuleActionBeforeRequestCallback;

  /** 自定义请求回调；省略时通过 ZentaoClient.request 发送请求，返回值沿用相同的响应处理流程。 */
  request?: ModuleActionRequestCallback;
}

/** 内置模块名称，同时允许用户扩展自定义模块名。 */
export type ModuleName =
  | 'user'
  | 'program'
  | 'product'
  | 'project'
  | 'execution'
  | 'productplan'
  | 'story'
  | 'epic'
  | 'requirement'
  | 'bug'
  | 'testcase'
  | 'caselib'
  | 'task'
  | 'effort'
  | 'feedback'
  | 'ticket'
  | 'system'
  | 'setting'
  | 'build'
  | 'testtask'
  | 'release'
  | 'file'
  | (string & {});

/** 禅道模块定义，由多个动作组成。 */
export interface ModuleDefinition {
  /** 模块名称，例如 `product`、`bug`。 */
  name: ModuleName;
  /** 面向用户展示的模块名称。 */
  display?: string;
  /** 模块说明。 */
  description?: string;
  /** 模块支持的动作集合。 */
  actions: readonly ModuleAction[];
}

/** 注册库查询选项；不传版本时返回完整的当前定义，不使用全局版本。 */
export interface ModuleQueryOptions {
  /** 仅返回该禅道版本支持的动作，以及至少含有一个支持动作的模块。 */
  version?: string;
}

/** 将模块动作和参数解析后的可执行请求描述。 */
export interface ModuleActionRequest {
  /** 模块名称。 */
  module: string;
  /** 匹配到的动作定义。 */
  action: ModuleAction;
  /** 原始调用参数。 */
  params: Record<string, unknown>;
  /** 已替换路径参数后的 API 路径。 */
  path: string;
  /** 已组装的查询参数。 */
  query?: Record<string, unknown>;
  /** 已组装的请求体。 */
  data?: Record<string, unknown>;
  /** 从 `id` 或 `{module}ID` 推断出的对象 ID。 */
  id?: number;
}
