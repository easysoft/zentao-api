# 变更日志

## 0.9.13 - 2026-12-23

### 新增

- `caselib` 支持管理用例库、查询库内模块和用例、批量创建用例。`caselib/import` 可导入结构化用例，保留步骤分组和预期结果。开源版逐条创建，中途失败时停止，已保存的用例不会回滚。
- `effort` 支持查询、登记、修改和删除任务工时，可用 `effort/batchCreate` 为同一任务批量登记工时。
- `task/finish` 支持通过 `left` 指定任务的预计剩余工时。禅道自动生成的完成日志仍将剩余工时记为 `0`。

### 修复

- 登录响应为空、格式异常或成功时缺少有效 Token，客户端会抛出 `E_INVALID_LOGIN_RESPONSE`，保留原有 Token 和账号配置。仅当服务端明确返回 `status: "fail"` 时抛出 `E_LOGIN_FAILED`。
- 禅道 Biz 12.7.1 支持查看、开始和完成任务，以及查看、编辑和删除测试用例。

### 测试

- 覆盖用例库校验、分组步骤导入、部分写入失败、批量工时参数校验和异常登录响应。

### 文档

- 补充用例库和任务工时示例，说明 Biz 12.7.1 删除工时所需的权限及对任务状态的影响。
- 精简 README，将模块注册说明移至使用指南，开发和测试说明移至 CONTRIBUTING.md。

## 0.9.12 - 2026-12-22

### 新增

- 新增 `project/get`、`system/get`、`build/get`、`testtask/get` 和 `release/get`。启用 `autoFill` 后，更新这些对象时会先查询一次详情，补齐未传入的字段。开源版 22.0～22.3 编辑应用时仍需传入完整参数。

### 修复

- 修改产品或执行时，省略 `acl` 不再将访问权限改为公开。`autoFill` 会保留访问白名单、产品权限组、执行团队和项目权限设置。
- 局部更新时，`autoFill` 会保留需求的评审人和来源、Bug 的截止日期和关联 Bug、任务的工时、工单的激活次数，以及各自的抄送人。显式传入的空值和零值仍然生效。
- `productplan/update` 保留产品计划的多个分支，显式传入 `branchID: 0` 可改为主分支。
- `testcase/update` 保留用例步骤的分组和顺序。单独修改预期结果或步骤类型时，每项都与原步骤对应。
- 编辑工作流字段时保留默认值和校验规则，重命名标签时保留筛选条件和排序。
- `doc/update` 自动补齐字段时跳过由协同文档快照生成的 Markdown 预览，避免覆盖原文。此时省略 `content` 会在发送 PUT 前抛出 `E_MISSING_PARAM`。数字父级 ID 按字符串提交。
- 禅道开源版 22.5 和 22.6 支持在更新待办前查询详情。`todo/update` 自动将详情中的日期转换为 `YYYY-MM-DD`。`meeting/update` 在修改会议名称时保留原日期和时间。
- `readFile` 和 `file/read` 支持禅道开源版 22.5～22.7。读取附件需要下载权限，SDK 会检查下载响应，按需在本地转换为 Base64。

### 测试

- 覆盖局部更新时的字段保留、显式清空、分组步骤和协同文档快照保护，以及旧版附件下载时的异常响应、超时和取消。

### 文档

- 补充旧版禅道读取附件和 Bug 截图的示例，说明更新协同文档时如何避免覆盖快照。

## 0.9.11 - 2026-12-21

### 修复

- 在支持批次绑定的禅道版本上，`file/create` 为指定了 `extra: ''`、`objectType` 和 `objectID` 的普通附件自动生成独立的 `uid`，避免随后保存其他对象时改变附件归属。显式传入的 `uid` 优先。
- 同一客户端在一次登录期间，若将同一个 `uid` 用于不同对象或重复创建对象，SDK 会在上传或保存前返回 `E_INVALID_PARAM`，写入结果为 `not-sent`。同一对象仍可分次上传图片。

### 测试

- 覆盖连续上传附件后保存文档、旧版本兼容、并发保存时的批次冲突、请求失败后重试和登录会话切换。

### 文档

- 更新普通附件上传示例，补充预上传图片与保存对象时复用 `uid` 的条件。

## 0.9.10 - 2026-12-21

### 修复

- `story/create` 在查询参数和请求体中传递相同的 `productID`，解决禅道 22.3 等版本创建需求时提示缺少产品 ID 的问题。
- `story/create` 支持通过 `plan` 指定所属计划，与 `story/update` 一致。
- `bug/create` 支持通过 `deadline` 指定截止日期。

### 测试

- 覆盖创建需求时的产品 ID 取值优先级、所属计划和评审状态，以及创建 Bug 时的截止日期。

## 0.9.9 - 2026-12-21

### 新增

- `parseFileReference` 从数字 ID、`file:ID`、读取或下载链接及协同文档图片地址解析文件引用。可从 `zentao-api/url` 单独导入。
- `resolveFileReference` 查询附件元数据，按文档 ID 和 GID 核对协同文档图片。文档副本共用 GID 时，支持用已取得的文档 HTML 按标题回查。
- `readFile` 返回附件元数据和 ArrayBuffer、Blob、Base64 文本或原始 Response。流式下载支持超时和取消。
- `createFileLink` 按当前站点的路由配置生成读取和下载链接。

### 修复

- `file/get` 保留 `1e03`、`+123` 等看起来像数值的编码 GID，避免将其转换为其他附件的数字 ID。

### 测试

- 覆盖跨站和安装目录校验、复制文档的图片归属、空文件、下载取消及三种路由模式。验证 Node、浏览器全局包和按需导入的读取行为。

### 文档

- 补充附件查询、文档图片解析、流式下载和链接生成示例。

## 0.9.8 - 2026-12-19

### 修复

- `doc/get` 将协同文档快照转为 Markdown 时，按 `sourceId` 从文档 HTML 中匹配原始图片链接。只取 `content` 时也能保留图片链接，无需额外请求附件。
- 使用 Vite 8 单独导入 `request` 时，打包后仍会初始化内置动作注册表。

### 变更

- 使用 Bun 1.5 生成 ESM 和类型声明，并行运行测试和独立检查。CI 默认只对变更文件执行 lint。

### 测试

- 覆盖图片顺序不同、重复引用和无效链接等情况，并验证类型检查失败时不会留下不完整的构建产物。

### 文档

- 补充使用 `Bun.write()` 将大附件流式写入磁盘的示例。

## 0.9.7 - 2026-12-09

### 新增

- `story/submitReview` 和 `story/review` 支持研发需求送审和提交评审结论。评审时省略指派人、优先级或预计工时，SDK 会查询一次需求详情，沿用缺省字段的当前值。
- `testtask/linkCase` 支持将用例的指定版本关联到测试单，`testtask/batchAssign` 支持批量指派当前测试单的用例执行人。
- `task/update` 支持通过 `execution` 将任务移到同一项目下的其他执行。

### 测试

- 覆盖新增动作的禅道版本限制、参数校验和失败回执，以及任务修改所属执行时的请求体。

### 文档

- 补充研发需求评审、测试单用例关联与指派、任务移动的使用示例。

## 0.9.6 - 2026-12-07

### 新增

- `request('workflowgroup/productOptions')` 自动跨页查询已启用且非专属的产品流程，每项返回整数 `id` 和流程名称 `name`。传入 `raw: true` 可读取服务端第一页的原始响应。
- `product/create` 支持传入 `workflowGroup`。站点要求选择产品流程时，将所选流程的 `id` 作为该参数提交。

### 测试

- 覆盖跨页筛选、无可选流程、后续页请求失败和原始响应，并验证创建产品时传入和省略 `workflowGroup` 两种情况。

## 0.9.5 - 2026-12-02

### 变更

- **`getObjectProps()` 的返回类型从 `Record<string, string>` 改为 `Record<string, ObjectProp>`。** 读取标签时，请将 `getObjectProps('bug').steps` 改为 `getObjectProps('bug').steps.label`。原先通过标签的 `(HTML)` 后缀识别富文本的代码，请改用 `textType === 'html'`。
- 新导出的 `ObjectProp` 类型提供字段的业务类型、展示优先级，以及适用的枚举值、文本格式和嵌套字段定义。
- 保存 profile 和返回账户记录时，减少对嵌套配置的重复复制。

### 修复

- 使用 Bun、esbuild 或 Vite 按需打包时，单独导入 `request` 或 `getModule` 也能使用内置动作。仅导入 `ZentaoClient` 时可省去注册表。
- `defineModules()` 批量注册遇到无效定义时，整批改动均不生效。请求在等待禅道版本检查期间遇到动作更新时，仍使用发起请求时选定的定义。

### 测试

- 增加字段定义、批量注册失败、并发更新动作及原始响应与克隆均取消时的回归测试。验证三种浏览器打包器的按需导入，以及浏览器全局包和 ESM 入口的版本与构建时间一致。

### 文档

- 更新 README 中读取字段定义的示例，并在 SDK 参考中补充 `ObjectProp` 各属性的含义。

## 0.9.4 - 2026-11-23

### 新增

- `iteratePages()` 支持按需读取列表，退出循环即停止请求后续页。本地筛选得到空页时仍按服务端分页信息继续，分页信息缺失或矛盾时抛出 `E_PAGINATION_INCOMPLETE`。
- `request()` 支持通过 `renderMarkdown` 在 `autoFill` 前将显式提交的富文本字段转为 HTML。协同文档正文默认保留 Markdown，显式指定 `contentType: 'html'` 后可参与渲染。
- `parseFileUrl()` 可解析附件的读取和下载链接，也可从 `zentao-api/url` 单独导入 URL 工具。`readImageFile()` 可按读取链接或文件 ID 获取图片内容、文件名和 MIME 类型。
- `supportsFileBinding()` 可按禅道版本判断是否支持用 `uid` 绑定附件。设置 `continueOnFileResolveError: true` 后，解析失败的图片会替换为原 `alt` 文本，缺少说明时使用原路径，正文可继续保存。
- 对象写入通过 `writeOutcome` 区分尚未发送、服务端拒绝、结果未知和已确认四种状态。`raw: true` 保留原始回执，可通过 `onWriteOutcome` 获取判定。

### 修复

- `file/create` 将不同上传回执中的有效文件 ID 统一为数字 `data.id`。上传和删除都能识别回执顶层或 `data` 中的失败标记。删除回执仅含 ID 时，写入结果为 `unknown`，自动清理会记录警告。
- 并发保存富文本时，附件异常中的 `uid`、文件 ID 和警告按请求隔离，调用方可通过 `cause` 取得原始异常。

### 测试

- 补充提前结束分页、Markdown 渲染顺序、写入中断与附件回执的回归测试，并验证打包后的 `zentao-api/url` 可独立加载。

### 文档

- 在使用指南中补充逐页查询、Markdown 写入、图片读取和写入结果判定的示例，并更新 SDK 参考。

## 0.9.3 - 2026-11-19

### 新增

- `request('setting/workHours')` 可读取每日可用工时（`dailyWorkHours`，单位为小时）和工时展示单位（`effortUnit`，取值为 `day` 或 `hour`）。返回数据的 TypeScript 类型为 `WorkHourSettings`。
- 该接口支持的最低禅道版本为 `23.0` / `biz14.0` / `max9.0` / `ipd6.0`。

### 测试

- 覆盖按日和按小时展示、小数工时、原始响应、返回类型推导及最低版本检查。

## 0.9.2 - 2026-11-19

- `extractFileIdFromUrl()` 支持从附件列表中的 `file-download` 路径和 GET 查询链接提取文件 ID。

## 0.9.1 - 2026-11-19

### 新增

- `extractFileIdFromUrl(url, siteUrl?)` 可从禅道图片的路径路由或 GET 查询路由提取文件 ID。相对路径可直接解析，带域名的 URL 需匹配指定站点及安装目录。
- `extractFileIdsFromHtml(html, siteUrl)` 可按 `<img>` 在富文本中的出现顺序返回 `[imgSrc, zentaoFileID]` 列表，保留重复引用，并对 `src` 中的 HTML 实体解码。

### 变更

- 获取当前用户资料改用 `GET /my/profile`。**从 0.9.0 升级时，请将 `request('my/info')` 改为 `request('my/profile')`。**

### 测试

- 覆盖两种路由、站点匹配、无效 ID、富文本图片顺序和重复引用，并验证两个方法在浏览器入口可用。

### 文档

- 在使用示例和 SDK 参考中补充了两个方法的参数与返回值。

## 0.9.0 - 2026-11-18

### 新增

- 新增 `my/info` 读取当前用户资料、`file/get` 查询附件元数据、`file/read` 读取附件内容。`file/read` 默认返回 `ArrayBuffer`，传 `stream: 1` 可取得 Base64 文本。
- 新增 `createLink()` 和 `parseLink()`，可根据 profile 生成和解析三种禅道页面路由。`createLink()` 默认返回完整网址，可通过全局或单次 `relative` 选项生成站内路径。
- 注册表和成功响应通过 `resultObjectType` 标识返回的业务对象类型。`getModuleActionParams()` 通过 `textType: 'html'` 标识富文本参数。对象字段词典同步了当前接口的字段和中文名称。
- 富文本图片可引用已有禅道文件 ID，也可通过 `fileResolver` 提供本地文件、浏览器 `File` 或 `Blob`。一次保存中，相同来源和文件名的图片只上传一次。手动预上传时，可让上传和保存使用同一 Token 和 `uid` 来绑定图片。

### 变更

- `file/create` 现在默认发送 `extra: 'editor'`。**上传普通附件时请显式传 `extra: ''`**。上传时可以省略 `objectType` 和 `objectID`。
- 使用 `request()` 写入 HTML 字段时，Node.js 和 Bun 现在会读取并上传 `<img src>` 中的 `file://` 本地图片。自动绑定需要禅道 `23.0 / biz14.0 / max9.0 / ipd6.0` 或更新版本，并包含服务端修复 `0a4de3a66f5` 或等效改动。**较早部署请使用已上传图片的 HTTP(S) URL**。
- 单张图片上传失败时默认继续保存，警告可从 `fileWarnings` 或 `onFileError` 读取。传 `continueOnFileUploadError: false` 可中止保存并清理本次上传。保存结果无法确认时会保留图片，供调用方按 `uid` 和文件 ID 核对归属。

### 测试

- 覆盖并发保存的图片归属、手动预上传、失败清理、附件读取、页面路由往返解析和结果对象类型，并扩展 Node 与浏览器入口的冒烟测试。

### 文档

- 补充附件与富文本图片、页面链接和响应类型的示例，更新 SDK 参考及禅道 API 模块文档。

## 0.8.5 - 2026-11-11

### 修复

- `story`、`requirement`、`epic` 的创建与变更补齐可选 `status` 参数，支持通过顶层参数指定状态，`data.status` 保持优先；无有效评审人时默认 `active` 并保留显式非空状态，有有效评审人时仍固定为 `reviewing`。
- `my/auditPlans` 的 `browseType` 默认值修正为枚举中的 `mychecking`，避免 CLI 等调用方校验失败。
- `bug/create` 将解析后的 `productID` 同时写入查询参数，兼容从查询参数读取产品 ID 的服务端；保留请求体、`data` 优先级和其他查询字段，不增加额外请求。

### 测试

- 覆盖三类需求六个动作的状态参数元数据、顶层参数与 `data` 优先级、评审状态处理、审计计划默认值，以及 Bug 创建的产品参数路由、类型转换、必填校验和注册表重置。

### 文档

- 同步三类需求状态字段与审计计划筛选默认值的模块文档，并重新生成 SDK 参考文档。

## 0.8.4 - 2026-11-11

### 新增

- 新增 `actionAssistant` 配置与导出的 `ActionAssistant` 类型，支持字符串或 `{ name, info? }`，通过 `ZenTao-Action-Assistant` 请求头向已支持该功能的禅道服务端提供操作日志标记，默认不发送。
- 支持客户端、全局和单次请求配置，以及用空字符串关闭标记；登录、上传和内部预取请求沿用有效配置，匿名配置探测不携带标记，profile 不保存该配置。

### 测试

- 覆盖标记序列化与校验、配置优先级、单次关闭、并发隔离、上传和内部预取透传，以及 profile 不持久化，并补充 Node 与浏览器 smoke 验证。

### 文档

- 补充操作辅助工具标记的使用方式、优先级、请求头限制与浏览器跨域配置要求，并重新生成 SDK 参考文档。

## 0.8.3 - 2026-11-09

### 新增

- `ZentaoError.params` 保存只读的模板参数，便于 CLI 等调用方生成自己的展示文案，无需解析英文错误消息；原消息、构造参数、错误码及默认 JSON 序列化保持兼容。

### 测试

- 验证参数副本、只读行为、业务原文与既有序列化契约。

## 0.8.2 - 2026-10-23

### 修复

- `story`、`requirement`、`epic` 的创建与变更在没有有效评审人且请求体未设置状态时，默认发送 `status: 'active'`，并保留通过 `data.status` 显式指定的非空状态。

### 测试

- 同步三类需求跳过评审时的默认状态断言，补充六个创建与变更动作保留显式状态的回归覆盖，并验证调用方数据不被修改。

## 0.8.1 - 2026-10-17

### 新增

- 新增 `deliverable/options`，按项目查询可提交的交付物定义，返回定义 ID 到名称的映射对象，与已提交交付物的分页列表独立。

### 修复

- 在 OpenAPI 更新后保留地盘十个搜索接口的 `param` 和未完成待办的 `status` 查询参数，避免规范遗漏导致兼容参数无法发送。

### 变更

- **兼容性变更**：`relation/unlink` 改为必传 `relationID`，发送 `DELETE /relations/{relationID}`，不再接受原来的五个路径参数；关系记录 ID 从 `relation/list` 返回的 `relations[].relationID` 获取，仅支持删除 `relationType` 为 `custom` 的自定义关系。
- 交付物列表新增 `wait`、`mine`、`reviewing` 筛选项，更新已有选项说明；`normal`、`pending`、`submitbyme` 分别表示已提交、待评审和由我发起，默认值仍为 `normal`。
- 同步交付物详情 `docInfo` 从字符串数组改为字符串的响应契约，以及关联列表的 `relationID`、`relationKey` 字段说明。

### 测试

- 增加交付物候选对象与分页列表、筛选选项、按关系 ID 删除及旧参数校验、全部 11 个兼容查询参数、返回类型推导和版本数量的回归覆盖。

### 文档

- 新增 2026-10-16 OpenAPI 增量变更清单，说明关联删除迁移、交付物接口和查询参数兼容处理，并重新生成 SDK 参考与禅道 API 模块文档。

## 0.8.0 - 2026-10-14

### 新增

- 同步 ZenTao 22.7 OpenAPI，纳入 130 个新增接口，扩展工作流管理、过程裁剪、质量保证计划、不符合项、机会、交付物、基线、项目变更、对象关联、人力资源日历、项目周报及个人贡献查询；运行时注册表共包含 42 个模块、360 个 action。
- 新增 `space/list`、`repo/list`、`repo/create`、`product/repos` 与 `my/createSSH`，支持查询代码库空间、浏览及创建 GitFox 代码库、查询产品关联代码库和添加当前用户的 SSH 公钥；需部署对应代码库 API 2.0 实现。
- `db/query` 新增 `count` 参数，支持显式传入 `false`。

### 修复

- 注册表生成器为所有 action 类型保留查询参数，正确解析说明性括号后的选项，避免将结构化筛选字段的枚举或“页面默认值”等说明误识别为参数选项、默认值。
- 补齐地盘搜索的 `param`、未完成待办的 `status` 参数，以及 `my/issues`、`my/risks` 的分页提取。

### 变更

- **兼容性变更**：地盘列表按 ZenTao 22.7 调整 `browseType` 默认值及枚举；任务、Bug、三类需求、测试单、问题与风险默认 `assignedTo`，反馈与用例默认 `assigntome`，工单默认 `assignedtome`，项目默认 `doing`。依赖旧筛选范围的调用需显式传入对应接口支持的值。
- 数据库与知识库的 8 个 action 迁入 OpenAPI 生成流程，保留既有调用名、参数约束、结果提取及异常响应处理；知识库接口的最低版本筛选增加开源版 `22.7`，实际可用性仍取决于服务端功能与权限。

### 测试

- 增加代码库及 SSH 公钥请求、工作流命名兼容、对象关联与日历结果提取、地盘查询、跨项目和执行的列表路径、版本筛选及注册表覆盖审计的回归测试。

### 文档

- 新增 ZenTao 22.7 OpenAPI 接口变更清单，说明新增接口、既有契约变化和地盘查询参数迁移方式，并重新生成 SDK 参考与禅道 API 模块文档。

## 0.7.2 - 2026-10-01

### 修复

- 修正 `knowledge/search` 的接口名称与说明，明确关键词可匹配标题或正文；`all` 模式允许同一条知识的不同关键词分别命中两个字段，单个关键词不能跨字段拼接。

### 测试

- 扩展关键词搜索响应样例，覆盖标题命中且正文为空的条目，以及混合结果的透传、分页和原始响应。

### 文档

- 同步知识模块文档，说明 `any` / `all` 的匹配规则，以及正文为空或 `null` 时服务端返回空字符串的约定。

## 0.7.1 - 2026-09-30

### 新增

- 新增 `db/query`、`db/tables` 与 `db/table`，支持 SQL 查询及分页、数据库表列表，以及元数据或建表 SQL 格式的表结构读取；通过 `raw: true` 可保留查询的 SQL、列信息和执行耗时。
- 新增 `knowledgelib/list`、`knowledge/list` 与 `knowledge/get`，支持浏览可访问的知识库、按知识类型和来源对象筛选知识，以及读取已保存的完整正文；知识库相关接口需部署商业知识库扩展。
- 新增 `knowledge/embeddingsSearch` 多知识库向量搜索，按匹配度返回片段；新增 `knowledge/search` 正文关键词搜索，支持任一或全部关键词匹配并分页返回完整正文，无需向量索引。

### 变更

- 将产品描述的字符串类型修正移至内置 override，保留上游 OpenAPI 定义，并确保重置注册表后仍按字符串发送产品描述。

### 测试

- 增加数据库与知识库接口的请求参数、结果提取、分页、空结果、异常响应和最低版本筛选覆盖，并验证重置注册表后产品描述修正仍然生效。

### 文档

- 补充数据库、知识库与知识模块文档，说明向量搜索和正文关键词搜索的参数、返回内容及适用范围。

## 0.7.0 - 2026-09-15

### 修复

- `product/create` 与 `product/update` 的 `desc` 按字符串发送，保留逗号、换行和空字符串，避免被错误转换为数组；使用 `autoFill` 更新时保留原描述。
- `feedback/close` 将 `confirmClose` 放入查询参数，不再写入 JSON 请求体，避免服务端将其当作反馈表字段。
- `bug/confirm` 自动预读详情并补齐省略的状态、指派人、类型、优先级、截止日期和抄送人，避免确认时重置这些字段；显式值保持优先级，字段齐全时不额外读取。预读失败或详情不完整时终止确认，此行为不依赖 `autoFill`。
- `product/create`、`product/update`、`feedback/close` 与 `bug/confirm` 将 HTTP 200 的 PHP/SQL 错误文本和空响应判为失败，保留原始响应文本，并支持通过 `throwOnFail` 抛出 `E_API_FAILED`。

### 变更

- `bug/confirm` 拒绝空状态及特殊指派人值 `closed`；确认指派人为 `closed` 的已关闭 Bug 时，需显式提供有效的 `assignedTo`，省略 `status` 仍保留已关闭状态。

### 测试

- 增加产品描述保留、反馈关闭参数路由、Bug 确认字段补齐与失败中止，以及写接口异常响应、原始响应和 HTTP 错误的回归覆盖。
- 真实环境测试增加确认 Bug 后仍保持激活状态的断言。

### 文档

- 明确三类需求的评审人字段在无需评审时可以省略，并重新生成产品与需求模块文档。
- 补充确认 Bug 的预读规则和已关闭 Bug 的处理示例，以及异常写响应的原文位置与回读后再决定是否重试的说明。

## 0.6.9 - 2026-09-12

### 新增

- 新增 `ModuleAction.beforeRequest` 及对应回调类型，支持在版本检查、`autoFill` 和参数解析完成后异步调整请求路径、查询参数、请求体等数据，普通请求和自定义请求均使用处理后的请求描述。

### 修复

- `story`、`requirement`、`epic` 的创建与变更根据有效评审人设置 `status: 'reviewing'`，未提供有效评审人时设置 `needNotReview: '1'`；补齐 `requirement/change` 的评审人字段，并允许省略评审人。

### 测试

- 增加 `beforeRequest` 的定义校验、异步执行与浅合并、上传准备、响应处理、错误传递及 `autoFill` 顺序的回归覆盖，并验证三类需求的评审参数处理。
- 扩展真实环境测试，覆盖更多对象的增删改查、状态流转、转化操作、不同范围的列表和四类文档空间，按依赖顺序清理临时数据，并输出动作、路径、失败与未覆盖项统计。
- 真实环境项目测试复用有效 Scrum 流程，支持通过 `ZENTAO_WORKFLOW_GROUP` 指定流程；加强 HTML 错误页、异常结果和清理失败的识别，避免测试误报成功。

### 文档

- 补充 `beforeRequest` 的调用时机、补丁语义与示例，以及真实环境测试的配置、覆盖报告和数据保留说明，重新生成 SDK 参考与需求模块文档。

## 0.6.8 - 2026-09-06

### 新增

- 公开 `ZentaoClient.fetch()`，支持使用完整 URL 复用客户端传输层，并显式传入 Token、缓存与凭据选项。
- 新增 `ModuleAction.request` 自定义请求回调及对应类型，在版本检查、参数解析和请求体准备后接管请求发送，继续复用结果提取、分页、上传校验与 `autoFill` 流程。
- `ZentaoClient.fromProfile()` 支持 `{ activate: false }`，只读恢复客户端，不切换当前账号或更新使用时间，适用于可读但不可写的存储。

### 修复

- 重新登录同一账号时保留已有自定义字段和未被显式覆盖的偏好，持久化的 `timeout` / `insecure` 与实际请求保持相同的选项优先级。
- Profile 修改在 Node.js / Bun 中使用文件锁，在支持 Web Locks 的浏览器中共用写锁，避免同机进程或同源页面并发写入时丢失更新。
- 损坏的 Profile JSON 或根结构抛出 `E_PROFILE_STORAGE_INVALID` 并保留原内容；权限、容量等存储错误统一为 `E_PROFILE_STORAGE_UNAVAILABLE`，只读恢复与账号切换保持一致的错误语义。
- `getZentaoConfig()` 在浏览器中显式省略 Cookie 等凭据，确保配置请求匿名发送。

### 测试

- 增加 Profile 并发写入、锁回收与超时、偏好保留、只读恢复及存储错误覆盖，以及匿名配置请求和自定义 Action 回调的响应处理、上传与 `autoFill` 回归测试。

### 文档

- 补充 Profile 偏好、并发保护、只读恢复和匿名配置查询说明，澄清删除回退顺序与浏览器入口在 SSR 中的运行时行为，并重新生成 SDK 参考文档。

## 0.6.7 - 2026-09-05

### 新增

- 为内置 Action 标注开源版、企业版、旗舰版与 IPD 版的最低禅道版本，模块查询 API 支持通过 `version` 筛选可用模块与动作，并从包入口导出 `isModuleName`。
- 新增 `ZentaoClient.getZentaoConfig()`，支持 24 小时配置缓存、强制刷新、并发请求合并与取消；启用 profile 持久化后保存配置及获取时间，并在 `fromProfile()` 时恢复缓存。
- 高阶 `request()` 支持全局 `version`、单次 `forceRefreshConfig` 与 `skipVersionCheckOnConfigError`，并在 `autoFill` 预读时复用本次解析的版本或跳过状态。

### 变更

- **兼容性变更**：完整的自定义 Action 定义必须包含非空 `minVersion` 数组，同一禅道系列不能重复，未列出的系列视为不支持。
- **兼容性变更**：登录成功前强制获取服务器配置，高阶请求发送前检查 Action 的最低版本；配置获取失败默认中止调用，可通过 `skipVersionCheckOnConfigError` 允许继续，但不能忽略版本不匹配或版本格式错误。
- 包内容检查改用 Bun 打包并检查归档文件。

### 测试

- 增加各禅道系列版本比较、模块过滤、请求拦截、配置缓存过期与并发刷新、取消、profile 持久化及失败重试的回归覆盖。

### 文档

- 补充版本检查、配置缓存与自定义 Action 迁移说明，重新生成 SDK 参考及各 Action 的最低版本文档。

## 0.6.6 - 2026-08-29

### 新增

- 新增 `story/getGrades`，并允许 `story/create` 通过 `grade` 设置需求层级。

### 修复

- 区分外部取消与请求超时，确保原始 `Response` 在读取、克隆和 BYOB 消费期间仍受取消与超时控制，并阻止携带 Token 或请求体的自动重定向。
- 修复对象与数组查询参数的序列化，统一拒绝不兼容的 `ReadableStream` 请求体，并加强 Node TLS 传输对中断和提前关闭响应的处理。
- `autoFill` 仅使用与更新操作路径一致的详情接口，并修正 `raw: true` 的返回类型，避免读取错误对象或把原始响应误判为归一化结果。
- 注册表生成器保留查询参数契约与请求体示例，校验合并列表的参数和结果字段一致性，并将非 Token OpenAPI operation 覆盖审计纳入完整检查。

### 变更

- 移除未使用的 BlockSuite 快照 HTML 转换链路，保留 Markdown 转换能力。
- 更新 TypeScript 与 TypeDoc 工具链，并简化公共类型导出。

### 测试

- 增加客户端取消、超时、重定向、原始响应、结构化查询、注册表合并、`autoFill` 与请求类型的回归覆盖。

### 文档

- 重新生成 SDK 参考与禅道 API 模块文档。

## 0.6.5 - 2026-08-21

### 新增

- `doc/createMyDoc`、`doc/createTeamDoc`、`doc/createProductDoc`、`doc/createProjectDoc` 与 `doc/update` 的请求体新增 `contentType`：`doc` 接收 Markdown 并生成支持协同编辑的块内容与 HTML 快照，`html` 保留直接存储 HTML 的旧格式。

### 变更

- 同步文档详情响应契约，以 `content` 表示 Markdown 正文、`html` 表示 HTML 快照，并由 `contentType` 标识文档格式。
- 补全 `my/meetings` 的会议列表项定义，不再将会议对象描述为字符串。

### 文档

- 刷新 OpenAPI 示例，并重新生成 SDK 参考与禅道 API 模块文档。

## 0.6.4 - 2026-08-19

### 新增

- 补充项目集下的产品和项目、项目下的执行，以及项目或执行范围内的问题、风险、会议和成员列表等 11 个 SDK action，确保所有非 Token OpenAPI operation 都有可追溯的注册定义。

### 修复

- 修复模块已有顶层 `list` 时同模块 scoped-list operation 被静默遗漏的问题，改由 `zentao-api-map.json` 提供语义化 action 名称。
- 仅在列表响应定义包含 `pager` 时生成 `pagerGetter`，避免非分页接口暴露无效的分页映射。

### 测试

- 增加非 Token OpenAPI operation 的独立或合并覆盖审计，以及分页字段生成的回归测试。

### 文档

- 重新生成 SDK 参考和禅道 API 模块文档，补充新增的 scoped-list action。

## 0.6.3 - 2026-08-19

### 新增

- `doc/get` 在文档格式为 `doc` 时自动将 BlockSuite 快照转换为 Markdown，并通过 `rawContent` 保留原始内容；HTML、纯文本和无法识别的内容保持不变。
- 自定义 action 的 `resultGetter` 与 `pagerGetter` 可通过可选第三参数读取当前请求的数据处理选项，便于按 `pick`、`limit` 等选项定制结果提取。

### 变更

- 扩展 OpenAPI 注册表维护流程，增加契约差异报告、action 映射规则和生成结果审计。

### 测试

- 增加文档快照转换、非快照透传、失败响应、getter 选项传递以及转换安全边界的测试覆盖。

### 文档

- 补充内置 BlockSuite 快照转换器的支持范围、扩展点与安全限制说明。

## 0.6.2 - 2026-08-18

### 新增

- 新增 `bug/confirm`，支持确认 Bug 并提交指派、类型、优先级、截止日期、抄送和备注等字段。
- `todo/create` 与 `todo/update` 支持通过 `objectID` 关联非自定义待办对象；`name` 仅在自定义待办中必填。

### 修复

- 修复 OpenAPI 更新后 `file/create` 的上传定义退化问题，继续按 `multipart/form-data` 处理文件输入。
- 修复注册表生成器无法完整解析包含嵌套中英文括号的选项标签问题。

### 变更

- `my/meetings` 的默认筛选改为未开始且本人参加的会议，并补充完整筛选项与标签。
- 更新任务实际时间、文档正文与父目录等字段说明，使生成的请求定义与接口约束一致。

### 测试

- 增加包含嵌套括号的查询选项生成测试。

## 0.6.1 - 2026-08-18

### 新增

- 高阶 `request()` 支持依据模块注册表构造 `multipart/form-data` 与表单请求；`file/create` 可在 Node.js/Bun 中上传本地路径，并在浏览器中上传 `File`、`Blob` 或内存数据。
- 新增文件上传输入与结果类型、`maxUploadBytes` 单次请求选项及明确的文件读取、大小限制和运行环境错误码；单个文件默认限制为 50 MiB。

### 变更

- OpenAPI 与注册表生成器保留请求媒体类型和二进制字段格式，`exportRegistry()` 同步导出请求体媒体类型。

### 测试

- 增加本地路径、内存数据、自定义 multipart action、浏览器运行时、错误处理和真实环境附件上传覆盖，并将 Node 与浏览器上传纳入构建烟雾测试。

### 文档

- 补充附件上传用法、浏览器限制和大小上限说明，并重新生成 SDK 参考与文件模块文档。

## 0.6.0 - 2026-08-18

### 新增

- 更新 OpenAPI 数据与内置模块注册表，新增问题、风险、会议、工作流、文档、待办和地盘模块，并扩展产品、项目、执行、反馈、工单等模块的关联操作。
- `getObjectProps` 补充新增模块以及产品、项目、执行的中文字段标签。
- 注册表生成器支持通过 `scripts/zentao-api-map.json` 覆盖模块、action 名称和属性；映射项可仅指定属性，并检测同一模块内的 action 重名。

### 修复

- 修正地盘列表、团队与关闭操作、关联对象创建、模块树等 API 的模块、action 和结果类型映射，确保生成的请求名唯一且路由正确。
- 统一解析 OpenAPI 花括号路径，正确识别详情与动词操作。
- 补全生成 GET action 的 `resultGetter`，确保模块树、业务与用户需求、任务、应用、工作流、文档和地盘列表等响应正确提取数据字段。

### 变更

- `RequestParamsFor` 调整为可扩展参数记录；内置请求名和返回数据类型改由生成的精简 action 索引推导。

### 测试

- 增加 API 映射、仅属性映射、action 唯一性、GET action 结果提取、路径分类和对象字段标签的测试覆盖。

### 文档

- 重新生成 SDK 参考和禅道 API 模块文档，补充新增模块、action 与字段定义。

## 0.5.5 - 2026-08-13

### 新增

- `execution/create` 请求体补充 `type`、`attribute`、`milestone`、`parent` 字段，支持创建瀑布/IPD 阶段。

## 0.5.4 - 2026-08-12

### 修复

- 修正 `bug/list` 的 `browseType` 选项：将错误的 `assignedtome` 改为 `assigntome`，并补充“由我解决”（`resolvedbyme`）筛选项。

## 0.5.3 - 2026-08-12

### 新增

- 新增 `exportRegistry()`，可导出模块注册表的简化定义或原始结构；默认递归移除函数属性，便于安全序列化为 JSON。

### 文档

- 重写 README 的快速开始与使用说明，并统一示例中 `limit` 的数值写法。

## 0.5.2 - 2026-08-11

### 变更

- 统一列表处理语义：过滤与搜索均为组内 AND、组间 OR；过滤兼容 `=`/`:` 相等写法，排序兼容 `field:desc`/`field_desc` 写法。
- `request()` 新增 `convertSingle`，支持在摘取字段前转换单条对象。
- 字段摘取沿用嵌套对象结构并忽略不存在路径，搜索会递归遍历嵌套对象与数组。

## 0.5.1 - 2026-08-11

### 新增

- `processData` 与 `request` 支持 `convert` 选项：可在过滤、搜索、排序与摘取之前自定义转换列表或单条对象数据。

## 0.5.0 - 2026-08-11

### 新增

- 新增 `getObjectProps`，按对象类型返回字段名到中文标签的映射，便于展示与表单标签生成。

## 0.4.1 - 2026-08-04

### 新增

- 带 scope 的列表请求支持显式传入 `scope` 与 `scopeID`，无需再依赖自动推断。

### 修复

- `task/create` 请求体补充 `parent` 字段，支持创建子任务。
- `task/update` 请求体补充 `parent` 字段，支持调整任务的父任务。

### 变更

- `getModule`、`getModuleAction` 在定义缺失时返回 `undefined`，行为更明确。
- 包管理统一改用 Bun。

## 0.4.0 - 2026-07-21

### 新增

- 新增 `getModuleActionParams`，统一返回某个 action 的参数定义，便于按需读取路径、查询与请求体参数。
- 请求支持 `raw` 选项：开启后直接返回未经处理的原始响应体，跳过 `ResponseData` 归一化与分页封装。

### 修复

- 单 scope 列表请求改用具体路径参数，避免路径拼装歧义。
- 澄清带 scope 列表的路径参数以及产品计划（productplan）列表的路径。
- 当 `autoFill` 回填前的 prefill 拉取失败时，中止本次 update，避免以不完整数据覆盖对象。

### 变更

- 拆分 `resolveActionRequest` 为多个辅助函数，并由 `resolveModuleCommand` 重命名而来，逻辑更清晰。

### 文档

- 补充 `raw` 请求选项的说明。
- 随 `ModuleActionRequest` 重命名重新生成 reference 文档。

## 0.3.3 - 2026-06-30

### 新增

- 新增 `autoFill` 选项：更新（update）类请求在省略部分字段时，可自动以对象现有值回填被忽略的字段，避免误清空数据。
- `autoFill` 支持通过全局选项（global options）统一开启，无需在每次调用时单独传入。

### 修复

- 修正 action getter 未接收到调用参数的问题，并支持解析嵌套字段映射（nested field maps）。

### 变更

- 移除 `ModuleAction.render` 定义，精简 action 定义结构。
- 当省略 `method` 与 `resultType` 时，改为依据 action 的 `type` 自动推断，减少冗余配置。

## 0.3.2 - 2026-06-29

### 新增

- 新增 `extendModuleAction`，可对已注册模块的某个 action 做深度合并式扩展，便于在不重写整体定义的前提下增量调整路径、参数与请求体。
- 引入内置覆盖（builtin overrides）机制：在自动生成的注册表之上叠加随 SDK 一起维护的人工补丁，已为执行（execution）、需求（story）、任务（task）等模块补齐生成流程无法表达的定义。
- 产品（product）与执行（execution）相关 action 的访问控制（acl）默认改为 `open`。

### 变更

- 拆分模块注册表为 `define`、`query`、`store` 三个职责模块，并通过 `registry.ts` 统一导出；内置覆盖经由注册表 post-reset 钩子接入，`resetModuleDefinitions` 后会自动重新应用。
- 按领域拆分 `src/types`，类型定义分散到各自的文件中，结构更清晰。
- `extendModuleAction` 的回调改为返回完整 action 定义，语义更明确。

### 测试

- 新增 `extendModuleAction` 与内置覆盖的注册表测试覆盖。

### 文档

- 补充 `extendModuleAction` 与模块注册表拆分的说明，并更新请求简写文档；重新生成 API 文档与参考。

### 新增

- `request()` 新增完整类型推导：导出 `BuiltinRequestName`、`RequestParamsFor`、`RequestResultFor` 类型，可根据请求名自动推导参数与返回数据类型，并支持 `"module"`、`"module/action"`、`"module/123"` 三种写法的类型提示。
- `ZentaoClient` 的 `request/get/post/put/delete` 支持 `responseType` 选项（`response` / `arrayBuffer` / `blob` / `auto`），并按返回类型提供方法重载；新增导出 `ClientRequestBodyType`、`ClientResponseType` 类型。

### 变更

- 改进请求体处理：仅在存在请求体时附加请求头，并完善 Node 环境下的请求体转换。
- 请求名为空或格式非法时以 `E_INVALID_REQUEST_NAME` 报错，避免静默放行。

### 测试

- 新增浏览器打包烟雾测试门禁，构建产物随 CI 一并校验。

## 0.3.0 - 2026-06-27

### 新增

- 新增本地数据处理工具，可对返回记录进行过滤、搜索、排序与字段裁剪：导出 `filterData`、`searchData`、`sortData`、`pickFields`、`pickFieldsSingle` 与统一入口 `processData`。
- `RequestOptions` 支持本地数据处理选项，可在请求时直接对结果做过滤、搜索、排序与字段挑选，并与 `limit` 协同生效。

### 变更

- 拆分 `utils` 为 `object`、`array`、`url` 三个子模块，结构更清晰。

### 文档

- 新增「数据处理」指南页与对应 API 参考。

## 0.2.1 - 2026-06-23

### 新增

- 请求名支持简写：省略 action（如 `"bug"`）等价于列表查询 `"bug/list"`；action 为数字（如 `"bug/123"`）等价于按 ID 获取 `"bug/get"`（自动带上 `id`）。
- 包入口新增导出 `getModuleNames`，可直接获取所有可用模块名称列表。

## 0.2.0 - 2026-05-25

### 新增

- 新增 `throwOnFail` 选项，可将禅道 API 失败响应升级为异常抛出，便于统一错误处理。
- 新增带类型的 ESM 浏览器子路径导出，UMD 全局包保留在 `./browser/global`。
- 新增 docs 自动生成与发布流程，并在文档站点导航中展示当前包版本号。

### 变更

- **破坏性**：收紧 `ZentaoClient` 请求体类型并移除 `createClient` 辅助函数，请改用 `ZentaoClient.init()` 或 `new ZentaoClient()`。
- **破坏性**：移除 `turndown` 依赖与 `htmlToMarkdown` 选项，相关 HTML 转换需在调用方自行处理。
- **破坏性**：调整浏览器 IIFE 入口路径，并将 `tsconfig` 切换至 NodeNext 模块解析。
- 模块注册表条目改为深度冻结，避免每次读取时克隆，提升性能。
- 用安全的动态 `import` 替换 `new Function` 实现的模块导入桩。
- 扩展公共 API 的 TSDoc，补全参数、返回值与边界情况说明。

### 修复

- 不识别的布尔参数取值改为以 `E_INVALID_PARAM` 报错，避免静默放行。
- 序列化 profile 存储的读改写过程，避免并发更新丢失。
- 写入 profile 存储改为原子写入，并收紧文件权限。
- 处理模块命令时保留显式的 `null` 值，避免被误判为未传。
- 生成代码中对所有字符串字面量做转义，并补全控制字符转义。
- 仅在存在请求体时附加 `Content-Type` 请求头。
- 校验 `baseUrl` 协议，并拒绝带有 query 或 hash 的取值。

## 0.2.0-beta.2 - 2026-05-11

### 新增

- 新增支持本地存储的持久化用户配置管理。
- 新增 VitePress 文档站点和生成的 SDK API 参考文档。
- 新增生成的禅道 API 模块文档。
- 新增文档生成脚本和包烟雾测试覆盖。

### 变更

- 重写 README，补充 API 参考、项目结构和贡献指南。
- 简化配置创建流程，并移除已废弃的拼写错误别名。
- 抽取共享的记录类型检查工具。
- 让参考文档生成过程保持确定性。
- 构建时阻止 TypeScript 生成不完整产物。

### 修复

- 修复配置相关导出。
- 修复请求布尔字段的严格解析逻辑。
- 隔离不安全 TLS 请求处理。
- 保护模块注册表读取结果，避免外部修改。
- 修复 `DefineModulesOptions` 中的 `replace` 拼写错误。
