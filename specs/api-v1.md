# 禅道 API v1 支持方案与实施计划

**待评审**。本文描述计划支持的 SDK 行为，示例中的 `apiVersion` 等选项尚未发布。

## 设计目标

v1 和 v2 各自维护完整的接口定义，共用注册表实现、请求流程和 HTTP 客户端。业务含义相同的操作沿用同一个 SDK 动作名，例如 `bug/list`。某个版本独有的操作可以单独注册。

- 现有用户默认使用 v2，调用方式、返回结构、版本检查和自定义扩展保持兼容。
- 使用 v1 时，SDK 实际发送的请求、TypeScript 类型、接口文档以及 CLI 和 MCP 展示的参数来自同一套定义。
- 每个声明支持的接口都能追溯到对应版本的服务端实现和测试。按禅道版本系列分别公布覆盖范围。

```mermaid
flowchart TD
    A["request('bug/list', params, options)"] --> B{确定 API 版本}
    B -->|v1| C["v1 注册表"]
    B -->|v2| D["v2 注册表"]
    C --> E["公共请求流程"]
    D --> E
    E --> F["ZentaoClient"]
    F -->|v1| G["/api.php/v1"]
    F -->|v2| H["/api.php/v2"]
    G --> I["按动作定义提取数据和分页信息"]
    H --> I
    I --> J["ResponseData"]
```

## 支持范围

### 如何统计

以禅道开源版 [21.2](https://github.com/easysoft/zentaopms/tree/zentaopms_21.2_20241206) 为首个源码基准，结合 IPD 6.1 的 v1 文档核对接口清单。两个版本的可用性分别验证。

| 来源 | 已核对的数量 | 用途 |
| --- | ---: | --- |
| [内置接口文档数据](https://github.com/easysoft/zentaopms/tree/zentaopms_21.2_20241206/db/api/16.0) | 82 个接口 | 1 个登录接口和 81 个业务接口，作为文档覆盖基线 |
| [路由配置](https://github.com/easysoft/zentaopms/blob/zentaopms_21.2_20241206/config/routes.php) | 138 条路由 | 确认路径、别名和入口类 |
| 路由与 [v1 入口类](https://github.com/easysoft/zentaopms/tree/zentaopms_21.2_20241206/api/v1/entries) 的公开 HTTP 方法 | 216 个候选组合 | 查找文档遗漏的操作，逐项核对方法参数、版本和可用条件 |
| [PR #8](https://github.com/easysoft/zentao-api/pull/8) | 42 个 SDK 动作，另含登录 | 迁移已有适配和测试 |

按 HTTP 方法和路径统计接口，按 `module/action` 统计 SDK 动作。产品、项目和执行下的需求列表可以共用 `story/list`，而 `GET /user` 可按 `fields` 拆成多个个人列表动作。因此，覆盖率按清单中已支持的接口数计算，同一接口只计一次。

### 文档与实现的差异

统一路径占位符后，82 个文档接口中有 80 个能匹配到 21.2 的路由和入口方法。另两个接口按下表修正，并保留原始文档编号和修正依据。

| 文档编号 | 操作 | 文档路径 | 21.2 实现 |
| --- | --- | --- | --- |
| 50 | 删除产品计划 | `DELETE /productsplan/:id` | [`DELETE /productplans/:id`](https://github.com/easysoft/zentaopms/blob/zentaopms_21.2_20241206/api/v1/entries/productplan.php#L83) |
| 53 | 产品计划关联 Bug | `POST /products/:id/linkBugs` | [`POST /productplans/:id/linkbugs`](https://github.com/easysoft/zentaopms/blob/zentaopms_21.2_20241206/api/v1/entries/productplanlinkbugs.php#L21-L28) |

路径匹配后还要检查参数和响应。例如 [21.2 创建需求](https://github.com/easysoft/zentaopms/blob/zentaopms_21.2_20241206/api/v1/entries/stories.php#L66-L89) 允许从路径或请求字段取得产品 ID，并要求填写 `title`、`spec`、`pri` 和 `category`。仅按 #8 的必填字段 `title` 生成参数提示会漏掉三项。

### 完整支持的验收标准

维护一份按禅道版本系列区分的覆盖清单。每条记录包含来源、文档编号、HTTP 方法、实际路径、适用条件、对应 SDK 动作、验证方式和结果。

1. **覆盖文档中的 82 个接口**。登录由 `client.login()` 负责，业务接口映射到独立动作或可反查具体作用域的列表动作。
2. **补齐源码中的公开接口**。逐项核对状态流转、评审、附件等候选接口。别名关联到同一实现。对缺少入口、参数不匹配或仅特定版本可用的项目，记录判断依据。
3. **按版本验证**。分别记录源码核对、模拟测试和真实环境验证结果。只有对应版本的公开接口全部覆盖、契约测试通过，才标记该版本完整支持。待核实项单列，不能计入已支持数量。

## 对外 API

### 调用方式

```ts
import { ZentaoClient, request } from 'zentao-api';

const client = new ZentaoClient({
  baseUrl: 'https://zentao.example.com',
  apiVersion: 'v1',
  token: process.env.ZENTAO_TOKEN,
});

const bug = await request('bug/7', {}, { client });

const bugs = await request('bug/list', {
  productID: 5,
  pageID: 2,
  recPerPage: 20,
  orderBy: 'id_desc',
}, { client });
```

允许通过 `request(name, params, { client, apiVersion: 'v1' })` 和底层 `client.request()` 的同名选项指定单次请求使用的协议。优先级为单次请求、客户端配置、默认 v2。单次覆盖不修改客户端、全局选项或保存的账号配置。

### 版本选择与登录

| 字段 | 含义 | 示例 |
| --- | --- | --- |
| `apiVersion` | REST API 协议 | `v1`、`v2`、`auto` |
| `version` | 站点实际运行的禅道版本 | `21.2`、`ipd6.1` |
| `minVersion` | 当前协议下某个动作支持的各系列最低版本 | 仅填写有依据的版本系列 |

先支持显式指定 v1 和 v2。显式选择 v1 时，即使站点也提供 v2，仍使用 v1。动作可用性沿用[现有版本检查](../src/misc/zentao-version.ts)，分别核对开源版、企业版、旗舰版和 IPD 版的支持范围。

`auto` 在版本范围核实后开放。复用 `getZentaoConfig()` 的缓存和并发请求合并机制，两个协议都可用时优先 v2。无法确定协议时提示用户显式指定。`skipVersionCheckOnConfigError` 只用于跳过已选协议的动作版本检查，不能据此推断协议。选定后遇到缺少动作、认证失败、超时或写入结果不明，都不自动切换协议重试。

v1 通过 `POST /tokens` 登录，接受只含 `token` 的成功响应。v2 保留 `POST /users/login`。继续使用 `account@server` 作为 Profile 键，保存协议偏好和取得 Token 时的实际协议。旧配置按 v2 读取，重新登录成功时明确覆盖旧值，包括从 v1 切回 v2。协议变化时，未经验证可跨协议使用的登录凭据需要重新获取。

### 查询、扩展与类型

```ts
import { exportRegistry, getModuleAction, getModuleActionParams, getModuleNames } from 'zentao-api';

const options = { apiVersion: 'v1', version: '21.2' } as const;

getModuleNames(options);
getModuleAction('bug', 'create', options);
getModuleActionParams('bug', 'create', options);
exportRegistry(options);
```

- [注册表查询](../src/modules/query.ts)和[导出](../src/modules/export.ts)保持同步，只接收已确定的协议。使用 `auto` 的 CLI 和 MCP 先解析站点版本，再用相同的协议和版本生成命令帮助、工具参数及实际请求。
- `defineModules()`、`defineModuleActions()` 和 `extendModuleAction()` 可指定目标注册表，默认只修改 v2。重置时分别恢复各自的内置定义。
- 两套注册表分别生成动作元数据。根据明确的协议推导请求名和结果类型，默认 v2 保持现有推导。`auto` 下类型有差异的动作返回对应类型的联合，运行时根据所选协议校验。

## 技术实现

### 生成接口定义

保留现有 v2 输入和生成文件。v1 将原始文档转换为 OpenAPI，按目标版本的路由、入口类和验证结果修正，再交给同一个生成器。

| 职责 | v1 拟新增 | v2 现有 |
| --- | --- | --- |
| 接口定义 | `data/zentao-openapi-v1.json` | `data/zentao-openapi.json` |
| 动作映射 | `scripts/zentao-api-map-v1.json` | `scripts/zentao-api-map.json` |
| 生成结果 | `src/modules/generated-v1.ts` | `src/modules/generated.ts` |
| 运行时扩展 | `src/modules/override-v1.ts` | `src/modules/override.ts` |

1. 新增 `scripts/import-v1.ts`，读取指定禅道源码版本的 `db/api/16.0/{module,api,apistruct}`，提取方法、路径、参数和响应结构。记录来源版本和修正项，剔除账号、Token 等示例数据。日常构建只读取仓库内的快照。
2. 扩展 [update-registry.ts](../scripts/update-registry.ts)，按协议读取输入，复用校验、类型生成和输出逻辑。映射文件以小写 HTTP 方法和规范化路径为键，负责动作名、参数映射、版本要求和结果提取规则。仅在声明无法表达时使用运行时扩展。
3. 两套定义分别执行覆盖审计。合并作用域列表时保留全部来源路径和可选作用域。顶层列表与作用域列表并存时分别命名。重名、遗漏和不一致的映射在生成阶段报错。

### 注册表与请求流程

将 [registry-store.ts](../src/modules/registry-store.ts) 中的单个模块表改为按协议创建的独立实例，复用现有的克隆、冻结、合并和校验逻辑。v1 使用完整的 `ModuleAction`，不依赖同名 v2 动作的字段和默认值。

| 层次 | 负责的工作 |
| --- | --- |
| [模块层](../src/modules/registry.ts) | 按协议查找冻结的动作定义，提供参数、结果和版本信息 |
| [请求层](../src/request/index.ts) | 绑定协议和动作，复用版本检查、富文本处理、自动补全、参数解析、分页和返回值处理 |
| [HTTP 客户端](../src/client/index.ts) | 统一处理站点地址、协议根路径、登录、Token、超时、取消和 HTTP 错误 |

一次调用只选择一次协议。显式协议在首次异步等待前绑定动作，`auto` 在等待站点配置前保留候选定义。分页迭代、`autoFill` 的详情查询以及附件上传、关联和清理都沿用同一协议和会话。并发请求不得通过改写共享的 `baseUrl` 切换协议。

客户端从站点根地址构造 `/api.php/v1` 或 `/api.php/v2`，兼容已带协议后缀的输入。客户端保持独立，不反向依赖模块层或请求层。请求层将协议特有的编解码逻辑分别放在 `src/request/protocol-v1.ts` 和 `src/request/protocol-v2.ts`，普通动作沿用公共发送流程。

### 参数和返回值

以上面的 `bug/list` 为例，[21.2 的 Bug 列表接口](https://github.com/easysoft/zentaopms/blob/zentaopms_21.2_20241206/api/v1/entries/bugs.php#L21-L47) 应收到以下请求。

```http
GET /api.php/v1/products/5/bugs?page=2&limit=20&order=id_desc
```

| SDK 参数 | v1 请求字段 | 处理规则 |
| --- | --- | --- |
| `productID` | 路径中的 `5` | 只从所属产品参数取值 |
| `pageID` | `page` | 沿用 SDK 页码 |
| `recPerPage` | `limit` | 控制服务端页大小，调用选项 `options.limit` 仅限制本地输出 |
| `orderBy` | `order` | 按动作映射，[反馈列表](https://github.com/easysoft/zentaopms/blob/zentaopms_21.2_20241206/api/v1/entries/feedbacks.php#L20-L26)仍用 `orderBy` |
| `browseType` | `status` | 仅在该动作支持此筛选语义时映射 |

为查询参数增加可选的 `apiName`，序列化时才替换字段名。声明 `resultGetter: 'bugs'`，通过 `pagerGetter` 读取 `page`、`limit` 和 `total`。对外沿用 [ResponseData](../src/types/response.ts)，例如服务端总数为 53 时返回 `pager: { page: 2, recPerPage: 20, total: 53 }`。

以下差异需要单独验证。

- **写入参数**。在[路径解析](../src/modules/resolve.ts)时区分目标对象和所属对象。创建需求或 Bug 时，`id`、`storyID`、`bugID` 都不能替代 `productID`。按协议声明必填字段和可写字段，保留显式 `data` 优先级。对该动作明确不支持的字段，在发送前报错。
- **自动补全**。详情和更新路径不一致时，在更新动作中显式关联详情动作。只补齐允许写入且用户未指定的字段，按字段将用户、版本对象转换为账号或 ID。详情读取失败时停止写入。
- **个人列表**。[21.2 的 `GET /user?fields=bug`](https://github.com/easysoft/zentaopms/blob/zentaopms_21.2_20241206/api/v1/entries/user.php#L215-L253) 默认每页 5 条，返回嵌套的列表和总数。显式发送页码和页大小，按实际发送值补充缺失的分页字段。信息不足时让 `iteratePages()` 报告分页不完整，不能假定每页 20 条。
- **响应与错误**。详情可直接返回业务对象，保留对象自己的 `status`。按接口约定识别 `error`、`result: 'fail'` 等失败响应，沿用 `throwOnFail`、HTTP 错误和 `writeOutcome` 语义。期望 JSON 却收到 HTML 时不能判定成功。`raw: true` 直接返回原始响应体，跳过结果提取、本地处理和 `throwOnFail`。
- **附件**。分别核对上传、读取和关联能力。依赖 v2 的 `uid` 绑定逻辑仅在当前协议和版本明确支持时启用。无法完成关联时在上传前提示，避免产生孤立附件。

## 如何复用 PR #8

以 [#8 的 v1 实现](https://github.com/HaoQianCheng/zentao-api/blob/876f83af0d47395c99c7908fbe779530ad64292f/src/modules/v1.ts) 和[测试](https://github.com/HaoQianCheng/zentao-api/blob/876f83af0d47395c99c7908fbe779530ad64292f/tests/api-v1.test.ts) 为迁移基准。

- 保留协议选项、登录处理、已核对的路径和字段转换。将用户、产品、项目、执行、Bug、任务、需求和个人工作共 8 个模块的 42 个动作逐项映射到 v1 注册表。
- 将 `ModuleAction.apiV1` 局部覆盖改成完整定义。把逐动作 `request` 回调中的参数映射、响应解析和分页提取移入公共流程或对应协议的处理函数。
- 迁移 33 个测试，补充下方回归用例。#8 在 21.2 上做过只读验证，写入仍需在可清理的测试环境验证。

## 实施计划

| 阶段 | 交付内容 | 完成条件 |
| --- | --- | --- |
| 1. 接口清单与生成 | v1 导入脚本、OpenAPI 快照、映射表、独立注册表和覆盖报告 | 82 个文档接口逐项可追溯，源码差异和候选接口单列。重复生成结果一致，v2 生成结果无意外变化 |
| 2. 显式协议与首批动作 | 登录、Profile、协议选择、公共请求流程、#8 的动作与测试 | 42 个动作和登录均有测试。显式 v1、v2 可并发使用，原有 v2 用例通过 |
| 3. 完整覆盖与验证 | 补齐文档接口、已确认的扩展接口和各版本差异，建立真实环境测试矩阵 | 按版本列出已验证、待核实和不可用项。目标范围内无遗漏，读写场景验证通过，测试数据清理可追踪 |
| 4. 自动选择与下游接入 | `auto`、类型推导、分版本文档、CLI 和 MCP 接入验证 | 版本边界有测试。相同站点下，SDK、文档、CLI 和 MCP 展示的动作及参数与实际请求一致 |

第一阶段先交付覆盖报告供评审，确定各版本的支持范围。第二阶段起只对外开放已经完成适配的动作，避免将导入的候选定义直接当作可用接口发布。

### 重点回归用例

| 场景 | 预期结果 |
| --- | --- |
| 创建需求同时传入 `id: 99` 和 `productID: 5` | 请求只能指向产品 5，缺少产品参数时在发送前报错 |
| 我的 Bug 共 12 条，每页 5 条 | 依次取得 5、5、2 条，无重复或遗漏。本地过滤不影响翻页 |
| 同一账号从 v1 切回 v2 后恢复 Profile | 恢复 v2 和对应的 Token，旧配置仍可读取 |
| 同一客户端并发使用两个协议 | URL、动作定义、分页和后续自动补全请求各自保持一致 |
| 自动识别失败、动作不存在、写入超时 | 不跨协议重发密码或写入请求，保留可判断的错误与写入结果 |
| 只扩展 v1 动作后查询和导出 | v2 的动作、参数和导出内容保持不变 |
| 返回业务状态、失败对象、HTML 或原始响应 | 业务字段不丢失，失败与成功可区分，原始响应不被改写 |

### 验证与性能

- 使用 `bun:test` 和 `Bun.serve()` 核对 HTTP 方法、路径、参数、请求体、返回值和实际请求次数。生成检查和覆盖审计分别覆盖两套注册表。
- 实施时执行 `bun run registry:check`、`bun run registry:audit`、`bun run check` 和 `bun run docs:build`。在已配置的独立测试环境执行 `bun run test:real`，分别记录站点版本、场景结果和清理情况。
- v1 注册表在首次访问时初始化。默认 v2 路径不增加网络请求，不在每次调用时合并两套定义。同步查询需要可直接访问的定义，延迟初始化仍可能增加浏览器包体积。
- 与实施前的 v2 基线比较 ESM 和浏览器包体积、初始化耗时、内存占用及连续分页耗时，记录首次和缓存命中后的请求次数。发布前复核性能差异及原因。
