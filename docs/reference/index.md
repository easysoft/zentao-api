# zentao-api

## Classes

| Class | Description |
| ------ | ------ |
| [ZentaoClient](classes/ZentaoClient.md) | 禅道 API 客户端，封装一次次原始 HTTP 调用。 |
| [ZentaoError](classes/ZentaoError.md) | SDK 统一错误类型。 |

## Interfaces

| Interface | Description |
| ------ | ------ |
| [ApiListResponse](interfaces/ApiListResponse.md) | 禅道 API 列表响应结构。 |
| [ApiResponse](interfaces/ApiResponse.md) | 禅道 API 通用响应结构，允许携带任意业务字段。 |
| [ClientRequestOptions](interfaces/ClientRequestOptions.md) | `ZentaoClient.request()` 的单次请求选项。 |
| [CreateFileLinkOptions](interfaces/CreateFileLinkOptions.md) | 用站点配置生成禅道页面链接。生成链接需要路由配置，无法跳过配置读取错误。 |
| [CreateLinkOptions](interfaces/CreateLinkOptions.md) | 创建禅道页面链接的参数。参数名和参数值由调用方按需 URL 编码，SDK 不二次编码。 |
| [DataRecordFilter](interfaces/DataRecordFilter.md) | 单条过滤条件，字段名支持 `.` 访问子字段。 |
| [DataRecordFilterGroup](interfaces/DataRecordFilterGroup.md) | 一组过滤条件，组内按 `operator` 组合；多组之间按 AND 组合。 |
| [DefineModulesOptions](interfaces/DefineModulesOptions.md) | [defineModules](functions/defineModules.md) 的选项。 |
| [ExportRegistryOptions](interfaces/ExportRegistryOptions.md) | [exportRegistry](functions/exportRegistry.md) 的选项。 |
| [FileContent](interfaces/FileContent.md) | 已核对的附件元数据及指定格式的内容。 |
| [FileCreateResult](interfaces/FileCreateResult.md) | `request("file/create")` 归一化后的结果。 |
| [FileHandlingOptions](interfaces/FileHandlingOptions.md) | 高阶请求的 HTML 图片处理配置；单次请求优先于全局选项。 |
| [FileReference](interfaces/FileReference.md) | HTML 图片中的文件引用；路径和名称已解码 HTML 实体。 |
| [FileUploadDataInput](interfaces/FileUploadDataInput.md) | 内存数据形式的上传输入。 |
| [FileUploadPathInput](interfaces/FileUploadPathInput.md) | Node.js/Bun 本地文件路径形式的上传输入。 |
| [FileWarning](interfaces/FileWarning.md) | 富文本图片处理中的错误上下文。 |
| [FromProfileOptions](interfaces/FromProfileOptions.md) | 从本地 profile 恢复客户端时的选项。 |
| [GetZentaoConfigOptions](interfaces/GetZentaoConfigOptions.md) | [ZentaoClient.getZentaoConfig](classes/ZentaoClient.md#getzentaoconfig) 的选项。 |
| [GlobalOptions](interfaces/GlobalOptions.md) | SDK 进程级全局默认选项，供请求和 [createLink](functions/createLink.md) 等辅助方法复用。 |
| [ImageFileContent](interfaces/ImageFileContent.md) | 图片附件的原始内容及按附件 ID 生成的文件名。 |
| [ListPage](interfaces/ListPage.md) | [iteratePages](functions/iteratePages.md) 交付的单页结果，包含本地处理后的记录和服务端分页信息。 |
| [LoginResponse](interfaces/LoginResponse.md) | 登录接口响应结构。 |
| [ModuleAction](interfaces/ModuleAction.md) | 禅道模块中的单个 API 动作定义。 |
| [ModuleActionPagerGetterMap](interfaces/ModuleActionPagerGetterMap.md) | 从原始响应中提取分页字段时使用的字段映射，值为原始响应中的字段路径（支持 `a.b` 嵌套）。 |
| [ModuleActionParam](interfaces/ModuleActionParam.md) | 模块动作的查询参数定义。 |
| [ModuleActionRequest](interfaces/ModuleActionRequest.md) | 将模块动作和参数解析后的可执行请求描述。 |
| [ModuleActionRequestBody](interfaces/ModuleActionRequestBody.md) | 模块动作请求体定义。 |
| [ModuleActionResponse](interfaces/ModuleActionResponse.md) | 模块动作响应定义。 |
| [ModuleDefinition](interfaces/ModuleDefinition.md) | 禅道模块定义，由多个动作组成。 |
| [ModuleQueryOptions](interfaces/ModuleQueryOptions.md) | 注册库查询选项；不传版本时返回完整的当前定义，不使用全局版本。 |
| [Pager](interfaces/Pager.md) | 禅道 API 原始分页结构。 |
| [ParsedFileUrl](interfaces/ParsedFileUrl.md) | 禅道附件页面路由。只有路径式 read 链接提供文件后缀。 |
| [ParseLinkOptions](interfaces/ParseLinkOptions.md) | 解析禅道页面链接的选项。 |
| [ProcessListOptions](interfaces/ProcessListOptions.md) | [processData](functions/processData.md) 处理列表时的选项；执行顺序为 转换 → 过滤 → 搜索 → 排序 → 限制数量 → 摘取。 |
| [ProcessSingleOptions](interfaces/ProcessSingleOptions.md) | [processData](functions/processData.md) 处理单条对象时的选项；执行顺序为 转换 → 摘取。 |
| [ReadFileOptions](interfaces/ReadFileOptions.md) | 读取任意附件，支持与 [resolveFileReference](functions/resolveFileReference.md) 相同的文档和传输选项。 |
| [RequestOptions](interfaces/RequestOptions.md) | 高阶 `request("moduleName")` / `request("moduleName/methodName")` / `request("moduleName/<objectID>")` 的单次调用选项。 |
| [ResolvedFileReference](interfaces/ResolvedFileReference.md) | 已核对附件 ID 和文档图片归属的元数据。省略服务端存储路径。 |
| [ResolveFileReferenceOptions](interfaces/ResolveFileReferenceOptions.md) | 附件查询选项。版本检查、超时和助手标记沿用高阶请求的默认值。 |
| [ResponseData](interfaces/ResponseData.md) | 高阶 `request()` 归一化后的返回数据。 |
| [ServerConfig](interfaces/ServerConfig.md) | 禅道 `?mode=getconfig` 返回的服务端配置。 |
| [WorkHourSettings](interfaces/WorkHourSettings.md) | 禅道系统的工时设置。 |
| [ZentaoClientOptions](interfaces/ZentaoClientOptions.md) | 创建 [ZentaoClient](classes/ZentaoClient.md) 时使用的配置。 |
| [ZentaoLink](interfaces/ZentaoLink.md) | 解析得到的禅道链接；空输入和外链仅返回 url 及必要的 external 标记。 |
| [ZentaoProfile](interfaces/ZentaoProfile.md) | 本地持久化的禅道账号 profile。 |
| [ZentaoProfileConfig](interfaces/ZentaoProfileConfig.md) | 保存到本地 profile 中的客户端偏好配置。 SDK 自动恢复 `timeout` / `insecure`；其余字段仅供上层应用读取和解释。 自定义值应使用 JSON 数据，不保留 Date、Map 等类型信息，不支持 BigInt 或循环对象。 |
| [ZentaoProfileRecord](interfaces/ZentaoProfileRecord.md) | 运行时返回的 profile，会额外带上 `account@server` 形式的 key。 |
| [ZentaoProfilesStore](interfaces/ZentaoProfilesStore.md) | 本地 profile 存储文件或浏览器 localStorage 中的 JSON 结构。 |

## Type Aliases

| Type Alias | Description |
| ------ | ------ |
| [ActionAssistant](type-aliases/ActionAssistant.md) | 操作辅助工具标记，对应 `ZenTao-Action-Assistant` 请求头。 字符串直接作为头值；对象去除字段首尾空白后序列化为 `name <info>`，没有详情时只发送名称。 对象名称不能为空，名称和详情不能包含尖括号或控制字符；最终头值仍须符合原生 Headers 的限制。 空字符串表示关闭标记；配置仅运行时有效，不保存到 profile。 |
| [BuiltinRequestName](type-aliases/BuiltinRequestName.md) | 内置模块支持的请求名：`module`、`module/action` 或 `module/123`。 |
| [ClientRequestBodyType](type-aliases/ClientRequestBodyType.md) | 请求体序列化方式。 |
| [ClientResponseType](type-aliases/ClientResponseType.md) | 响应体解析方式。 |
| [DataRecord](type-aliases/DataRecord.md) | 本地数据处理的基础记录类型，对应一条对象数据。 |
| [ErrorCode](type-aliases/ErrorCode.md) | SDK 已知错误码，对应 [ERRORS](variables/ERRORS.md) 的 key。 |
| [ExportedModuleAction](type-aliases/ExportedModuleAction.md) | 导出的模块动作定义。 |
| [ExportedModuleDefinition](type-aliases/ExportedModuleDefinition.md) | 导出的模块定义。 |
| [FileBindingOptions](type-aliases/FileBindingOptions.md) | 附件绑定能力查询使用的版本和配置读取选项。显式 version 优先于全局版本，forceRefreshConfig 优先使用站点实际版本。 |
| [FileCreateParams](type-aliases/FileCreateParams.md) | `request("file/create")` 的参数。 |
| [FileReferenceSource](type-aliases/FileReferenceSource.md) | ID、链接或本地解析结果。传入已解析的引用时，ID 均属于当前客户端的站点。 |
| [FileResolver](type-aliases/FileResolver.md) | HTML 图片解析器。函数可异步执行；映射依次按路径和文件名查找自身属性。 映射的字符串值以命中的 key 为文件名。未命中、抛错或返回无效来源时按 [FileHandlingOptions.continueOnFileResolveError](interfaces/FileHandlingOptions.md#property-continueonfileresolveerror) 处理。 |
| [FileResponseType](type-aliases/FileResponseType.md) | 文件内容的返回格式。 |
| [FileUploadSource](type-aliases/FileUploadSource.md) | 高阶 `request()` 可接受的文件输入。 |
| [HttpMethod](type-aliases/HttpMethod.md) | SDK 支持的 HTTP 方法。 |
| [LinkProfile](type-aliases/LinkProfile.md) | 链接处理只使用站点地址与服务器配置，无需账号或 Token。 |
| [LinkRequestType](type-aliases/LinkRequestType.md) | 禅道页面路由模式。 |
| [ListPagerInfo](type-aliases/ListPagerInfo.md) | 列表分页信息别名。 |
| [MarkdownRenderer](type-aliases/MarkdownRenderer.md) | 将一个显式提交的 Markdown 字段渲染为 HTML。上下文给出注册表中的模块、动作和字段名。 |
| [ModuleActionBeforeRequestCallback](type-aliases/ModuleActionBeforeRequestCallback.md) | 请求发送前的回调，在版本检查、autoFill 和参数解析完成后、请求体准备前调用。 可直接修改本次请求，或返回 `path`、`query`、`data`、`params`、`id` 的部分字段作为补丁。 返回值浅合并到解析后的请求描述中，同名字段以返回值为准；对象字段整体替换。 合并后的请求用于请求体准备、请求发送和响应处理，不会重新执行版本检查、autoFill 或参数解析。 回调抛出或拒绝时终止本次请求，错误原样传递。 |
| [ModuleActionGetterFn](type-aliases/ModuleActionGetterFn.md) | 从原始响应中提取数据时使用的函数形态。 |
| [ModuleActionMethod](type-aliases/ModuleActionMethod.md) | 模块动作使用的 HTTP 方法；兼容生成定义中的小写方法。 |
| [ModuleActionName](type-aliases/ModuleActionName.md) | 模块动作名称，允许除基础动作外的自定义名称。 |
| [ModuleActionParamOption](type-aliases/ModuleActionParamOption.md) | 模块动作参数可选项。 |
| [ModuleActionParamRole](type-aliases/ModuleActionParamRole.md) | 模块动作参数角色。 |
| [ModuleActionRequestCallback](type-aliases/ModuleActionRequestCallback.md) | 自定义动作的请求发送逻辑，在版本检查、参数解析和请求体准备完成后调用。 返回原始响应数据，后续按动作定义提取结果、分页并应用请求选项。 默认原样传递回调抛出的异常。需要附加附件批次或警告时，SDK 为当前请求创建异常，并通过 `cause` 保留原异常。 |
| [ModuleActionRequestMediaType](type-aliases/ModuleActionRequestMediaType.md) | 高阶请求支持的请求体媒体类型。 |
| [ModuleActionResultFieldMap](type-aliases/ModuleActionResultFieldMap.md) | 从原始响应中重映射业务数据字段的映射表。 键为输出字段名，值为原始响应中的字段路径（支持 `a.b` 嵌套）。 |
| [ModuleActionResultObjectType](type-aliases/ModuleActionResultObjectType.md) | 返回业务对象的 SDK 资源类型，或从调用参数读取类型的可序列化规则。 `null` 表示没有统一对象类型；类型名称不要求是已注册的模块名。 |
| [ModuleActionResultType](type-aliases/ModuleActionResultType.md) | 模块动作结果形态。 |
| [ModuleActionType](type-aliases/ModuleActionType.md) | 模块动作类型：基础 CRUD 或自定义动作。 |
| [ModuleName](type-aliases/ModuleName.md) | 内置模块名称，同时允许用户扩展自定义模块名。 |
| [ObjectProp](type-aliases/ObjectProp.md) | 禅道对象的字段定义。 |
| [ParsedFileReference](type-aliases/ParsedFileReference.md) | 普通附件按数字 ID 定位，协同文档图片由文档 ID 和 GID 共同定位。 |
| [RequestParamsFor](type-aliases/RequestParamsFor.md) | 根据内置请求名推导出的参数类型。字段细节以运行时 registry 为准，这里保持可扩展。 |
| [RequestProcessOptions](type-aliases/RequestProcessOptions.md) | - |
| [RequestResultFor](type-aliases/RequestResultFor.md) | 根据内置请求名推导出的 `ResponseData.data` 类型。 |
| [ResolvedFile](type-aliases/ResolvedFile.md) | 文件解析器返回的来源；字符串表示路径，未指定名称时沿用输入名称。 |
| [SortExpr](type-aliases/SortExpr.md) | 排序表达式；推荐 `字段:asc\|desc`，兼容 `字段_asc\|desc`。 |
| [SortFn](type-aliases/SortFn.md) | 自定义排序比较函数。 |
| [WriteOutcome](type-aliases/WriteOutcome.md) | 目标对象的写入结果。 |

## Variables

| Variable | Description |
| ------ | ------ |
| [BUILD](variables/BUILD.md) | 构建标识，由构建脚本通过 `__ZENTAO_API_BUILD__` 注入。 |
| [ERRORS](variables/ERRORS.md) | SDK 已知错误码到默认消息的映射表。 |
| [VERSION](variables/VERSION.md) | SDK 版本号，由构建脚本通过 `__ZENTAO_API_VERSION__` 注入。 |
| [ZENTAO\_PROFILES\_STORAGE\_KEY](variables/ZENTAO_PROFILES_STORAGE_KEY.md) | 浏览器环境下用于在 `localStorage` 中保存 profile 数据的 key。 |

## Functions

| Function | Description |
| ------ | ------ |
| [addProfile](functions/addProfile.md) | 添加或覆盖一个本地 profile，并把它设置为当前使用的 profile。 |
| [createFileLink](functions/createFileLink.md) | 校验当前站点的附件并生成读取或下载链接。只查询文件信息和路由配置，不读取文件内容。 read 使用附件实际扩展名，download 使用 html 视图。输出不携带调用方的查询参数或登录凭据。 |
| [createLink](functions/createLink.md) | 根据 profile 的服务器配置创建禅道页面链接，同步执行且不访问存储或网络。 |
| [defineModuleActions](functions/defineModuleActions.md) | 为已存在的模块追加或覆盖动作。 |
| [defineModules](functions/defineModules.md) | 注册或扩展模块定义。 |
| [deleteProfile](functions/deleteProfile.md) | 删除指定 profile。 |
| [exportRegistry](functions/exportRegistry.md) | 导出注册表。 |
| [extendModuleAction](functions/extendModuleAction.md) | 扩展已存在的模块动作。 |
| [extractFileIdFromUrl](functions/extractFileIdFromUrl.md) | 从禅道图片或附件下载链接提取文件 ID，支持路径路由和 GET 查询路由。 |
| [extractFileIdsFromHtml](functions/extractFileIdsFromHtml.md) | 按富文本 HTML 中 `<img>` 的出现顺序提取禅道图片引用，保留重复项。 |
| [filterData](functions/filterData.md) | 按条件组过滤列表，多组之间按 AND 组合。 |
| [getAllProfiles](functions/getAllProfiles.md) | 列出本地保存的所有 profile。 |
| [getGlobalOptions](functions/getGlobalOptions.md) | 获取当前全局选项的快照。 |
| [getModule](functions/getModule.md) | 获取模块定义。 |
| [getModuleAction](functions/getModuleAction.md) | 获取指定模块下的某个动作。 |
| [getModuleActionParams](functions/getModuleActionParams.md) | 获取指定模块下的某个动作的参数。 |
| [getModuleNames](functions/getModuleNames.md) | 返回当前运行时注册表中的所有模块名。 |
| [getObjectProps](functions/getObjectProps.md) | 获取禅道对象的字段定义。 |
| [getProfile](functions/getProfile.md) | 获取指定 profile。 |
| [getProfileKey](functions/getProfileKey.md) | 根据 profile 的账号和禅道站点地址生成稳定 key。 |
| [isModuleName](functions/isModuleName.md) | 判断模块名是否已注册。 |
| [iteratePages](functions/iteratePages.md) | 按需读取列表，从指定页码（默认 1）开始，每次迭代请求一页。退出循环即停止取页。 每页沿用 [request](functions/request.md) 的本地处理选项，筛选后为空的页也会交付。是否翻页依据服务端 pager。 |
| [parseFileReference](functions/parseFileReference.md) | 解析数字 ID、`file:ID`、禅道读取与下载链接或协同文档的 `file-ajaxQuery` 图片地址。此函数不发送请求。 |
| [parseFileUrl](functions/parseFileUrl.md) | 解析禅道附件的读取或下载路由。路径式链接可附带普通查询参数。 用查询参数指定路由时，模块、方法和文件 ID 必须唯一，且不能与路径路由混用。 |
| [parseLink](functions/parseLink.md) | 解析禅道页面链接，同步执行且不读取浏览器当前位置、存储或网络。 |
| [pickFields](functions/pickFields.md) | 对列表中的每条对象摘取指定字段。 |
| [pickFieldsSingle](functions/pickFieldsSingle.md) | 从单条对象中摘取指定字段，支持通过 `.` 访问子字段，保留嵌套结构。 |
| [processData](functions/processData.md) | 处理单条对象：按 转换 → 摘取 的顺序执行。 |
| [readFile](functions/readFile.md) | 读取当前站点的附件或协同文档图片。先校验 file/read 的版本要求，再解析归属并按数字 ID 读取内容。 |
| [readImageFile](functions/readImageFile.md) | 从当前禅道站点读取图片附件。路径中有图片后缀时直接调用 file/read。 无后缀的读取链接和数字 ID 先通过 file/get 取得扩展名，缺少扩展名时取文件标题的后缀。 |
| [request](functions/request.md) | 按模块名或模块动作名请求禅道 API。 |
| [resolveFileReference](functions/resolveFileReference.md) | 按附件 ID、链接或协同文档图片引用查询当前站点的文件信息，不读取文件内容。 文档复制后 GID 可能重复，先核对文档和 GID，必要时按目标文档内的图片标题查询并再次核对。 |
| [searchData](functions/searchData.md) | 对列表做大小写不敏感的模糊匹配。 |
| [setGlobalOptions](functions/setGlobalOptions.md) | 以浅合并的方式更新全局选项。 |
| [sortData](functions/sortData.md) | 对列表排序，返回新数组（不修改入参）。 |
| [supportsFileBinding](functions/supportsFileBinding.md) | 判断当前禅道版本是否支持用 uid 将编辑器附件绑定到对象。版本门槛与实际保存共用。 |
| [switchProfile](functions/switchProfile.md) | 切换当前使用的 profile，并刷新其 `lastUsedTime`。 |
