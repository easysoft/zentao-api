# SDK 架构与变更入口

一个外部调用有两处分界。注册库把名称解析成可执行的动作，客户端把该动作送达禅道。两者之间的请求层负责版本、附件、钩子和结果处理。用户可替换动作，也可直接使用客户端。

## 依赖与所有权

下图的箭头表示使用关系。构建在发布前生成产物，运行时注册只影响当前 SDK 实例所在的模块环境。

```mermaid
flowchart TD
  spec["OpenAPI + action 映射"] --> gen["update-registry"]
  gen --> builtins["generated.ts"]
  entry["主入口 / browser ESM / 浏览器全局"] --> reg["内置覆盖与注册 API"]
  entry --> request["request / iteratePages"]
  reg -->|注入内置动作预读| request
  reg --> store["冻结的模块与动作"]
  store --> builtins
  request --> store
  request --> resolve["路径、query、body 与 result/pager getter"]
  request --> rich["Markdown、HTML 及附件事务"]
  request --> response["response.ts 归一化、分页、投影"]
  request --> client["ZentaoClient"]
  client --> lifetime["RequestLifetime 释放信号与读取分支"]
  client --> transport["fetch / Node 单请求 TLS"]
  client --> profiles["profile 读写与锁"]
  profiles --> persist["文件 / localStorage"]
  docs["API 文档生成器"] --> reg
  url["独立 url 入口"] --> routes["附件路由解析"]
```

| 修改对象 | 规则与状态的所有者 | 验收入口 |
| --- | --- | --- |
| HTTP 接口、action 名称和参数 | 上游事实在 `data/zentao-openapi.json`，SDK 命名和不能推断的元数据在 `scripts/zentao-api-map.json`。生成器产出运行时定义和内置名称类型。手写钩子与增量修正在 `modules/override.ts` | `registry:check` 校验产物，`registry:audit` 独立核对每个 operation 归宿 |
| 运行时扩展、查询和导出 | `modules/define.ts` 接受定义，store 持有已冻结的模块。查询返回冻结引用，导出可选去除函数。唯一有序 Map 原子发布扩展；组合入口重置后直接应用内置覆盖 | modules、export、result-object-type 测试 |
| 路径、参数与结果 | `modules/resolve.ts` 处理模板、schema、getter；显式 scope 优先，别名顺序为 execution、project、product。`request/index.ts` 控制调用顺序与 raw/规范化分流 | resolve、before-request、write-response、request-types 测试 |
| 请求期的状态 | 每次写调用独占阶段和回执；每个附件事务独占 uid、替换、清理和警告；每个迭代器独占页码、原始行数、全局选项快照与版本。身份变化由 client 会话检查识别 | write-outcome、html-file-request、markdown-write、iterate-pages 测试 |
| 客户端、鉴权与配置 | client 实例持有 token、绑定的 profile、服务端配置及同实例进行中的配置请求。公开配置请求使用独立的凭据与缓存策略。进程默认值只通过 `misc/global-options.ts` 设置。`init()` 设置默认客户端 | client、action-assistant、zentao-config、zentao-version 测试 |
| 持久数据与并发 | `profiles/index.ts` 负责 store 格式、当前账号及 profile 合并。Node 用文件锁和原子改名，浏览器用 Web Locks，缺少 Web Locks 时由本实例队列串行。磁盘配置时间戳供后续实例复用 | profiles、profile-file-lock、profile-browser-lock、profile-storage-errors 测试 |
| 运行环境、错误和诊断 | `misc/environment.ts` 选择传输；Node 的 insecure 设置按请求生效。`misc/errors.ts` 拥有错误码与消息。写结果、异常详情和回调向调用方报告失败，重试写入的决定留给调用方 | client.edge、error-params、write-outcome 测试 |
| 工具与数据处理 | `utils/data.ts` 处理本地筛选、排序和字段投影；`utils/link.ts` 处理站点页面路由；`utils/file-url.ts` 解析附件路由；`utils/html.ts` 使用 parse5；doc-helper 处理快照转换 | data、link、url、html-files、doc-helper 测试与无依赖 url 子入口 smoke |
| UI、文档和交付 | UI 是 VitePress 默认主题。手写指南解释用法；TypeDoc 从公开 TS 契约生成 reference；API 生成器从应用内置覆盖后的注册库生成模块文档。Bun 构建浏览器 IIFE，tsc 生成 Node/浏览器 ESM 和声明 | docs:build，Node、browser bundler、发布包 smoke，CI Node 18/20/22 |

运行 `bun run build` 后，`bun run architecture:check --dot` 可输出全部 ESM 文件及本地导入边。上图的请求到注册库箭头表示读取查询视图；内置覆盖在注册入口装配。公开 TypeScript 接口在 `src/types`，类型依赖由编译器擦除。

## 应分别维护的契约

- 文件 ID 提取、已解析 HTML 的 img src 和严格附件路由共用一个解析器。三种模式接受的路由及 HTML 实体解码次数有不同的公开用例。
- 普通请求接受服务端历史 pager；按需迭代必须严格验证页码和原始行数才能安全决定下一页。本地过滤后的行数不能用于判断终止。
- 普通业务对象、嵌套的附件回执、要求明确成功标记的 coder 动作各有服务端证据。错误归类决定是否能清理已上传的临时文件。
- 同一实例并发配置请求共享网络结果；profile 锁保护跨实例存储写入。两者的生命周期和取消语义各自独立。
- `./url` 是面向零依赖使用方的发布入口。浏览器 ESM 和 IIFE 分担无全局副作用的导入与显式全局注入。

进度、已选方案和待确认事项见 [治理记录](architecture-progress.md)。
