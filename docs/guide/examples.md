# 常见 API 示例

本页示例使用高阶 `request()`。请求名可以写成 `module`（默认列表）、`module/action` 或 `module/<objectID>`（详情快捷写法）。可用模块和动作来自 SDK 模块注册表，完整列表见 [ZenTao API](/zentao-api/)。

## 获取产品列表

```ts
import { ZentaoClient, request } from 'zentao-api';

ZentaoClient.init({
  baseUrl: 'https://zentao.example.com',
  token: 'your-token',
});

const result = await request('product/list', {
  recPerPage: 20,
  pageID: 1,
});

console.log(result.data);
console.log(result.pager);
```

也可以省略 `/list`，直接使用模块名：

```ts
const result = await request('product', {
  recPerPage: 20,
});
```

## 按需翻页

`request()` 读取指定的一页。`iteratePages()` 默认从第 1 页开始，第一次进入循环才发送请求。下面的查询在找到第一个名称含“发布”的仓库时结束。

```ts
import { iteratePages } from 'zentao-api';

async function findReleaseRepo(spaceID: number) {
  for await (const page of iteratePages<{ id: number; name: string }>(
    'repo/list',
    { spaceID, recPerPage: 20, orderBy: 'id_asc' },
    { search: ['发布'], searchFields: ['name'] },
  )) {
    if (page.data.length) return page.data[0];
  }
}
```

用 `pageID` 指定起始页，支持 `page` 别名。筛选、搜索、排序和 `limit` 都作用于当前页。即使本地匹配数为零，只要服务端分页信息显示还有记录，继续迭代就会请求下一页。退出循环后停止取页。

迭代器交付的每页都有 `data` 和 `pager`。缺少有效分页信息、服务端回传的页码与请求不符，或服务端返回空列表却声明还有后页时，本次迭代抛出 `E_PAGINATION_INCOMPLETE`。业务失败沿用 `E_API_FAILED`。

## 获取产品详情

详情接口可以使用完整动作名，也可以把对象 ID 写在请求名里。

```ts
const product = await request('product/1');
```

## 获取 Bug 列表

Bug 列表支持按产品、项目或执行范围查询。传入对应范围 ID 后，SDK 会根据模块动作定义组装路径。

```ts
const bugs = await request('bug/list', {
  productID: 1,
  status: 'active',
  recPerPage: 20,
});
```

## 确认 Bug

```ts
await request('bug/confirm', { bugID: 1001, comment: '已确认问题' });
```

省略 `status`、`assignedTo`、`type`、`pri`、`deadline` 或 `mailto` 时，SDK 会先读取当前 Bug，再补齐这些字段，避免服务端将缺省字段重置。显式传入的值（包括 `data` 中的值）保持优先级；全部提供时不额外读取详情。预读失败或状态为空时终止写入，此行为不依赖 `autoFill`。

已关闭 Bug 的指派人可能是特殊值 `closed`，不能作为账号回传。确认这类 Bug 时请明确提供有效的 `assignedTo`；省略 `status` 会保留其已关闭状态。

## 解决 Bug

```ts
const result = await request('bug/resolve', {
  bugID: 1001,
  resolution: 'fixed',
  resolvedBuild: 12,
});

console.log(result.status);
```

## 创建任务和修改所属执行

```ts
const task = await request('task/create', {
  executionID: 1,
  name: '实现文档站',
  type: 'devel',
  assignedTo: 'dev1',
});
```

已有任务通过 `task/update` 的 `execution` 字段移到同一项目下的其他执行。当前账号需要有原执行和目标执行的访问权限。

```ts
await request('task/update', { taskID: 42, execution: 34 }, { autoFill: true });
```

`autoFill` 会用任务的现值补齐其他字段，见[只更新部分字段](./installation.md#只更新部分字段)。

## 登记和修正任务工时

`effort/list` 根据 `taskID` 返回全部有效工时，默认按记录 ID 降序排列。`effort/get`、`effort/update`、`effort/delete` 使用工时记录 ID。

```ts
await request('effort/create', {
  taskID: 42, date: '2026-05-06', work: '联调登录接口', consumed: 1.25, left: 3,
});
const logs = await request('effort/list', { taskID: 42 });

// 确认要修正的是工时记录 123，再仅修改工作内容。
await request('effort/update', { id: 123, work: '联调登录和注销接口' }, { autoFill: true });
const revised = await request('effort/123');
```

一次登记多条时，使用 `effort/batchCreate` 并传 `{ taskID, efforts: [{ date, work, consumed, left }, ...] }`。以上操作适用于开源版 22.0、Biz 12.7.1、Max 8.0、IPD 5.0 及各系列更高版本。

禅道会根据工时记录重新计算任务消耗和状态。对单人任务，最新记录的 `left` 会影响任务当前剩余工时。登记时填写 `0` 可能完成任务，删除最后一条记录可能让任务恢复为未开始。请在调用 `effort/delete` 前核对工时记录 ID。

Biz 12.7.1 的任务工时删除接口会因剩余工时的返回类型报错。SDK 在该版本使用 `DELETE /efforts/{effortID}`，需要日志删除权限。删除最后一条工时后，任务消耗归零，状态和剩余工时可能保留原值。

`task/start` 和 `task/finish` 都支持显式传入 `left`。在开源版 22.2、Biz 12.7.1 和 IPD 6.1 的单人任务上，完成后通过 `task/get` 仍可读到传入的 `left`，自动生成的完成日志将剩余工时记为 `0`。要登记尚未完成的工作，请用 `effort/create`。

## 研发需求评审

将草稿需求提交给评审人。评审人使用自己的账号提交结论。

```ts
await request('story/submitReview', { storyID: 17, reviewer: ['lisi'] });

// reviewerClient 已使用评审人 lisi 的账号登录。
await request('story/review', { storyID: 17, result: 'pass' }, { client: reviewerClient });
```

有待明确的需求用 `clarify`。拒绝首版需求时传 `result: 'reject'` 和 `closedReason`，原因为 `duplicate` 时再传目标需求 ID `duplicateStory`。撤销变更版本用 `revert`。多人评审时，每个账号提交自己的结论，可用 `story/get` 查看需求当前状态。

省略 `assignedTo`、`pri` 或 `estimate` 时，SDK 会先读一次需求详情，保留缺省字段的当前值。显式传齐这三个字段时只发送评审请求。`reviewedDate` 默认为客户端当前本地时间，也可显式传入。

## 管理用例库

`caselib/list` 返回当前账号可见的库名和 ID。`caselib/browse` 分页返回指定库中的用例。库内模块可通过 `caselib/modules` 查询，无需先查产品模块。用例库支持开源版 22.0、Biz 12.7.1、Max 8.0、IPD 5.0 及各系列更高版本。

用例库与测试套件共用 ID 空间。编辑或删除库、创建或导入用例前，SDK 会先核对目标库是否有效。批量写入只核对一次，启用 `autoFill` 的编辑会复用库详情。

```ts
const libraries = await request('caselib/list');
const library = await request('caselib/12');
const cases = await request('caselib/browse', { libID: 12, pageID: 1, recPerPage: 20 });

await request('caselib/update', { id: 12, name: '移动端回归' }, { autoFill: true });
await request('caselib/createCase', {
  libID: 12, title: '保存设置', type: 'feature',
  steps: ['修改语言', '保存'], expects: ['可选中文', '显示保存成功'],
});
await request('caselib/import', {
  libID: 12,
  cases: [
    { title: '正常登录', type: 'feature', steps: ['输入正确的账号和密码'], expects: ['进入首页'] },
    { title: '密码错误', type: 'feature', steps: ['输入错误的密码'], expects: ['提示密码错误'] },
  ],
});
```

`caselib/import` 只新增结构化用例。请先把 Excel 等文件解析成 `cases` 数组。无步骤的用例也可使用 `caselib/batchCreateCase`。保存后通过 `caselib/browse` 查询用例 ID，用 `caselib/viewCase` 读取步骤，用 `testcase/update` 和 `testcase/delete` 编辑或删除用例。

`createCase` 和 `import` 默认把每条步骤作为独立步骤。需要分组时，可传 `steps: ['登录', '输入密码', '提交', '退出']`、`stepType: ['group', 'item', 'item', 'step']` 和 `expects: ['', '密码已隐藏', '进入首页', '返回登录页']`。分组行的预期结果留空，两个子步骤的编号为 `1.1` 和 `1.2`。

开源版的文件导入依赖网页上传会话，SDK 会先校验所有行，再按顺序调用 `createCase`。中途失败会停止，已保存的用例不会回滚。可从失败响应的 `raw.confirmed` 或传输异常的 `details.confirmed` 查看已确认条数。请先通过 `caselib/browse` 核对，再补充未保存的用例。商业版通过 `showImport` 一次提交所有行。

`caselib/create` 在部分版本会收到空响应。SDK 会比较创建前后的库列表来确认新增 ID。若 `writeOutcome` 为 `unknown`，请先查询库列表再决定是否重试。

## 测试单关联用例并指派执行人

先把用例的指定版本关联到测试单，再按用例 ID 指派执行人。下例将用例 42 的第 2 版和用例 53 的第 1 版关联到测试单 17，并将用例 42 指派给 `lisi`。

```ts
await request('testtask/linkCase', {
  testtaskID: 17, case: [42, 53], version: [2, 1],
}, { throwOnFail: true });

await request('testtask/batchAssign', {
  testtaskID: 17, caseIdList: [42], assignedTo: 'lisi',
});
```

关联时只提交尚未加入该测试单的用例，重复关联会重建执行记录并重置指派人。指派仅对当前测试单生效。用例自身的所属执行可在 `testcase/create` 时通过 `execution` 指定，已有用例的编辑接口不支持迁移所属执行。

## 在请求发送前调整请求数据

通过 `extendModuleAction()` 为动作设置 `beforeRequest`。SDK 会等待回调完成，再准备请求体并发送请求。

```ts
import { extendModuleAction, request } from 'zentao-api';

extendModuleAction('product', 'list', {
  beforeRequest: async (command) => ({
    query: { ...command.query, recPerPage: 50 },
  }),
});

const products = await request('product');
```

回调可以直接修改解析后的请求，也可以返回 `path`、`query`、`data`、`params`、`id` 的部分字段作为补丁。返回值浅合并到请求描述中，同名字段以返回值为准，`query`、`data`、`params` 等对象字段整体替换，需要保留原字段时可像上例一样展开。自定义 `ModuleAction.request` 也会收到合并后的请求。回调报错会终止本次请求，错误原样传递。

回调执行时，版本检查、`autoFill` 和参数解析已经完成，补丁不会重新执行这些步骤。修改 `params` 会影响后续结果和分页 getter 的入参；调整实际发送的路径、查询参数或请求体，应分别返回 `path`、`query` 或 `data`。超时、客户端、响应处理等选项仍通过 `request()` 的第三个参数传入。

## 直接调用 REST 路径

当你需要调用尚未注册到模块系统的接口时，可以使用底层 `ZentaoClient.request()`。

```ts
import { ZentaoClient } from 'zentao-api';

const client = new ZentaoClient({
  baseUrl: 'https://zentao.example.com',
  token: 'your-token',
});

const raw = await client.request('/products/1', {
  method: 'GET',
});
```

## 当前用户基础资料

禅道 `23.0 / biz14.0 / max9.0 / ipd6.0` 起，可以查询当前 Token 对应用户的基础资料：

```ts
const me = await request('my/profile');
console.log(me.data?.account, me.data?.realname);
```

返回字段为 `id、dept、account、realname、nickname、avatar、role、type`，其中 `avatar` 可为空字符串或 `null`。

## 上传附件与下载二进制

Node.js/Bun 中，高阶 `request()` 可以直接读取本地文件路径并按 `multipart/form-data` 上传。单个文件的默认大小上限为 50 MiB，可通过 `maxUploadBytes` 调整。

不关联业务对象时，可省略 `objectType` 和 `objectID`。

`file/create` 将回执里的有效文件 ID 统一放在 `data.id`，类型为数字。支持直接返回 ID、顶层 `id`、`data.id`，以及 `data` 本身为 ID 的回执。

`file/create` 和 `file/delete` 会检查回执顶层和 `data` 中的 `status`、`result`。若一层明确失败，归一化响应返回 `status: 'fail'` 和 `writeOutcome: 'rejected'`，并优先采用失败层的消息。设置 `throwOnFail: true` 时抛出 `E_API_FAILED`。

直接删除和富文本附件自动清理都以顶层成功标记确认删除。若回执只有文件 ID，`file/delete` 的 `writeOutcome` 为 `unknown`，自动清理会记录 `cleanup` 警告。

```ts
await request('file/create', {
  file: '/tmp/zentao-api-upload.txt',
  extra: '',
  objectType: 'story',
  objectID: 1001,
}, {
  maxUploadBytes: 10 * 1024 * 1024,
});
```

浏览器不能读取本地路径，需要传入用户选择的 `File` 或 `Blob`：

```ts
await request('file/create', {
  file: fileInput.files![0],
  extra: '',
  objectType: 'bug',
  objectID: 1001,
});
```

禅道 `23.0 / biz14.0 / max9.0 / ipd6.0` 起，上传文档编辑器图片可增加可选的 `extra`：

```ts
await request('file/create', {
  file: '/tmp/editor-image.png',
  extra: 'editor',
});
```

`extra` 也可放在 `params.data` 中，优先于平铺参数。省略时默认发送 `'editor'`，普通附件可显式传 `extra: ''`。上传接口的最低版本保持不变；该字段仅用于上传。

当 `extra: ''`、`objectType` 和正整数 `objectID` 同时指定时，SDK 会为每次普通附件上传生成独立的 `uid`，通过上传请求的查询参数传递。即使在同一登录会话中连续给 Bug 上传两个附件，再保存协同文档，这两个附件也不会进入文档保存所用的默认批次。普通附件上传后直接按文件 ID 引用即可。

自动隔离要求禅道支持并保留客户端 `uid`（版本要求见下文）。旧版本或因配置获取失败而跳过版本检查时，普通附件沿用原请求格式。显式传入的 `uid` 优先于自动生成的批次。

`file/update` 用于修改文件名称，要求 `fileID` 和 `fileName`，最低版本为 `22.5 / biz13.5 / max8.5 / ipd5.5`：

```ts
await request('file/update', { fileID: 42, fileName: 'report.pdf' });
```

同一客户端在一次登录期间会检查显式批次的归属。给不同对象指定相同的 `uid`，或用已占用的批次再次创建对象时，SDK 会在上传新图片和提交对象之前返回 `E_INVALID_PARAM`，写入结果为 `not-sent`。同一对象可以分步上传多张图片。请求未发出或被明确拒绝时会撤销本次占用，结果不明时应先核对原对象。不同客户端或进程各自管理批次，请始终为每个新对象生成唯一的值。

要为同一对象预上传图片，给 `file/create` 传入唯一的 `uid`。随后用同一客户端和 Token 保存对象，在保存参数中传入相同的值。以下 Node.js 示例把预上传的图片显示在 Bug 步骤里。

```ts
import { randomUUID } from 'node:crypto';

const uid = randomUUID();
const uploaded = await request('file/create', { uid, file: '/tmp/screenshot.png' }, { client, throwOnFail: true });
await request('bug/update', {
  id: 46,
  uid,
  steps: `<img src="file:${uploaded.data!.id}" alt="复现截图">`,
}, { client, autoFill: true });
```

也可以直接使用底层客户端。它会自动识别 `FormData`、`Blob`、`ArrayBuffer`、`URLSearchParams` 等原生请求体；普通对象默认按 JSON 发送。

```ts
const form = new FormData();
form.set('file', file);
form.set('objectType', 'bug');
form.set('objectID', '1001');

await client.request('/files', {
  method: 'POST',
  body: form,
});
```

查询附件元数据使用 `file/get`，最低版本为 `22.5 / biz13.5 / max8.5 / ipd5.5`。`fileID` 可以是十进制 ID 或已编码的 GID。纯数字按 ID 处理，`1e03`、`+123` 等 GID 保留原值，由 SDK 编码路径参数。

```ts
const attachment = await request('file/get', { fileID: 42 });
const sameAttachment = await request('file/42');
// fileID 也接受既有 Base64 编码 gid，按原值传入，由 SDK 编码路径段。
```

禅道 `22.5 / biz14.0 / max9.0 / ipd6.0` 起，可用 `readFile` 一次取得附件元数据和内容。默认的 `data` 是 `ArrayBuffer`。浏览器可选择 `Blob`，需要纯 Base64 文本时选择 `base64`。这三种模式都会将完整内容载入内存。

开源版 22.5～22.7 使用 `GET /files/{fileID}/download`，沿用客户端的 Token，需要附件下载权限。指定 `responseType: 'base64'` 或 `stream: 1` 时，SDK 在本地转换为 Base64。23.0 起使用 `GET /files/{fileID}/read`。两种接口都支持读取 Bug 正文中的本站图片。

```ts
import { readFile } from 'zentao-api';

const report = await readFile('file:42', { client });
console.log(report.filename, report.contentType, report.data.byteLength);

const screenshot = await readFile('file-read-42.png', { client });
const download = await readFile('file-download-42.html', { client, responseType: 'blob' });
const text = await readFile(42, { client, responseType: 'base64' });
```

`readFile` 会先检查版本，再用 `file/get` 查询文件名和扩展名。用协同文档图片地址读取时，会核对目标文档的归属，必要时复用传入的 `document.html`。已知数字 ID 且只需内容时可直接调用 `file/read`，省去元数据查询。

```ts
const content = await request('file/read', { fileID: 42 });
if (content.data instanceof ArrayBuffer) {
  const bytes = new Uint8Array(content.data);
  console.log(bytes.byteLength);
}

const base64 = await request('file/read', { fileID: 42, stream: 1 });
console.log(base64.data); // Base64 字符串
```

`stream` 默认为 `0`，也接受字符串 `"0"`、`"1"`。静态结果类型为 `ArrayBuffer | string`；`raw: true` 直接返回内容。两种模式都完整载入内存，HTTP 错误沿用 `E_HTTP_ERROR`，错误正文保留在 `details.body`。

如果旧版下载接口返回 JSON 消息或登录页，SDK 会抛出 `E_API_FAILED`。使用底层客户端时需自行选择接口和响应类型。以下示例适用于开源版 23.0 及以上：

```ts
const bytes = await client.request('/files/42/read', {
  responseType: 'arrayBuffer',
});
```

下载大文件时，`readFile` 的 `responseType: 'response'` 保留原始 `Response`，收到响应头后即可逐块读取。`signal` 可取消整个操作，`timeout` 分别作用于每次请求，并持续到下载响应体消费完毕。放弃下载时调用 `response.body?.cancel()`，已经取得 reader 时改用 `reader.cancel()`。

```ts
const controller = new AbortController();
const { data: response } = await readFile(42, {
  client, responseType: 'response', signal: controller.signal, timeout: 120_000,
});
if (!response.body) throw new Error('附件响应缺少正文');
// Bun 可直接将响应流写入本地指定路径。
await Bun.write('./attachment.zip', response.body);
```

已知数字 ID 且只需响应流时，也可直接用 `client.request('/files/42/read', { query: { stream: 0 }, responseType: 'response' })`。`stream: 1` 让禅道生成整份 Base64 文本，下载原始字节应使用 `stream: 0`。

## 生成附件读取和下载链接

将附件写到富文本或协同文档时，用 `createFileLink` 生成站点页面地址。它复用客户端的站点配置和 `createLink` 路由规则，支持 GET、PATH_INFO 和 PATH_INFO2。无论生成哪种链接，都会查询元数据、核对附件 ID，并在遇到文档图片时核对归属。生成链接不会下载文件。

```ts
import { createFileLink } from 'zentao-api';

const src = await createFileLink(298, { client, method: 'read', relative: true });
// PATH_INFO 站点示例 /pm/file-read-298.png
const href = await createFileLink('file:312', { client, method: 'download', relative: false });
// GET 站点示例 https://example.com/pm/index.php?m=file&f=download&fileID=312

// 浏览器中通过 DOM 设置属性，序列化时自动转义查询字符串。
const a = document.createElement('a');
a.href = href;
a.textContent = '下载报告';
console.log(a.outerHTML);
```

省略 `method` 时沿用已有链接的方法，数字 ID 和文档图片默认生成读取链接。读取链接采用附件扩展名，无法确定时抛出 `E_API_FAILED`。下载链接使用 `html` 视图。生成的 URL 不含凭据，打开时沿用访问者的禅道权限。站点配置可由客户端缓存。即使已设置全局版本，也需要有效的路由配置。

## 用 Markdown 写入富文本

`request()` 接受应用提供的 `renderMarkdown` 回调，可以同步或异步返回 HTML。例如，使用应用里的 Marked 渲染需求描述：

```ts
import { marked } from 'marked';
import { request } from 'zentao-api';

await request('story/change', {
  id: 1001,
  title: '登录需求',
  data: { spec: '**验收条件**：用户可以登录', verify: '' },
}, {
  renderMarkdown: markdown => marked.parse(markdown),
});
```

SDK 只将本次 POST / PUT 显式提交的顶层富文本字段传给回调，第二个参数包含 `module`、`action` 和 `field`。`params.data` 支持对象和 JSON 字符串，同名字段优先于平铺参数。空字符串可清空字段，空白和已有 HTML 保留原文。渲染完成后才执行 `autoFill` 预读、`beforeRequest` 和 HTML 图片处理。渲染失败会中止本次写入。

协同文档的 `content` 默认按 Markdown 提交，包括正文里的图片示例。要把它渲染为 HTML，在创建或更新文档时显式传入 `contentType: 'html'`。应用也可以用 `setGlobalOptions({ renderMarkdown })` 配置默认回调，单次传 `renderMarkdown: false` 可关闭。

如果 `doc/get` 从协同编辑器快照生成了 Markdown 预览，预览可能缺少原文中的块或格式。`doc/update` 的 `autoFill` 会跳过这类预览。此时省略 `content` 会在发送 PUT 前抛出 `E_MISSING_PARAM`。需要保留快照并只改标题时，请使用禅道文档编辑器。显式提交 `content` 会替换正文。

<a id="html-富文本文件"></a>

## HTML 富文本图片

`request()` 仅处理请求体中描述以 `(HTML)` 结尾或 `textType: 'html'` 的顶层字符串字段。SDK 在 `beforeRequest` 后识别 `<img src>`。`<a>` 的属性和文字原样提交，链接内的图片也会处理。

Node.js/Bun 可以在 HTML 中使用本地文件 URL：

```ts
const result = await request('story/change', {
  id: 1001,
  title: '登录需求',
  spec: '<img src="file:///tmp/screenshot.png" alt="screenshot.png">'
    + '<img src="file:42" alt="existing.png">',
});

console.log(result.fileWarnings);
```

`file:///tmp/screenshot.png` 表示绝对路径，`file://path/to/screenshot.png` 表示相对当前工作目录的路径。SDK 将上传返回的 `url` 写入图片 `src`，保留部署子目录和查询参数。对于 `file:42` 或仅返回 ID 的上传响应，SDK 按服务器路由配置生成站内链接，例如 `/file-read-42.png`。

只需解析 URL 时，可从 `zentao-api/url` 导入工具，无需加载 HTTP 客户端或 HTML 解析器。主入口也导出相同的函数。用 `extractFileIdFromUrl` 从图片 `src` 或附件下载链接提取文件 ID。相对路径可直接传入。带域名的 URL 还需传入禅道站点地址（含安装目录），站点或文件路由不匹配时返回 `undefined`。

```ts
import { extractFileIdFromUrl, parseFileReference, parseFileUrl } from 'zentao-api/url';

extractFileIdFromUrl('/sub-path/file-read-298.png'); // 298
extractFileIdFromUrl('/sub-path/file-download-298-left.html'); // 298
extractFileIdFromUrl(
  'https://example.com/sub-path/?module=file&amp;method=read&amp;fileID=298',
  'https://example.com/sub-path',
); // 298

parseFileUrl('/sub-path/file-read-298.WEBP'); // { fileID: 298, method: 'read', extension: 'webp' }
parseFileUrl('/file-download-298-left.html'); // { fileID: 298, method: 'download' }

parseFileReference('file:298'); // { type: 'file', fileID: 298 }
parseFileReference('/file-ajaxQuery-Zy1hYmM=-doc-7-YWJj-editor.html');
// { type: 'documentImage', docID: 7, gid: 'abc' }
```

`parseFileReference(source, siteUrl)` 识别数字 ID、`file:ID`、读取与下载链接以及协同文档的图片地址。指定站点时，`/pm/` 下的安装只接受该目录内的路径和链接。解析不发起请求，遇到外站地址、重复的路由参数或无效 GID 时返回 `undefined`。文档图片还需查明归属才能得到数字文件 ID。

用 `resolveFileReference` 取得数字 ID、文件名、推断的 MIME 类型和归属信息。它只查询元数据。解析后的对象视为当前站点的引用，处理外部输入时直接传原始 URL，或在解析时提供 `client.siteUrl`。

```ts
import { resolveFileReference } from 'zentao-api';

const attachment = await resolveFileReference('file:298', { client });
console.log(attachment.fileID, attachment.filename, attachment.contentType);

const image = await resolveFileReference('file-ajaxQuery-Zy1hYmM=-doc-7-YWJj-editor.html', { client });
console.log(image.fileID, image.objectID, image.gid);
```

同一张图片复制到其他文档后，GID 可能重复。SDK 先用 GID 和文档归属参数查询 `file/get`。服务端可能回退到全局 GID 查询，因此 SDK 会核对返回的文档 ID 和 GID。未匹配时，从目标文档 HTML 中找到同一图片的 `alt`，按文档 ID 和标题查询，再次核对归属。已有 `doc/get` 的 `data` 时，传入 `{ client, document: data }` 可复用其中的 `html`。无法确认归属时抛出 `E_FILE_REFERENCE_MISMATCH`，权限和网络错误直接向上传递。

用 `readImageFile` 读取当前站点的图片，可传 URL、同站点的解析结果或数字 ID。路径带已知图片后缀时直接调用 `file/read`。数字 ID 和无后缀的读取链接先查 `file/get`，以 `extension` 为准，缺省时取 `title` 后缀。查询式链接中的 `t=png` 等视图参数可能是默认值。

下载链接、有歧义的查询和非图片路径会在请求前返回 `undefined`。元数据表明附件不是图片或读取到空内容时也返回 `undefined`，请求错误会抛出。

```ts
import { readImageFile } from 'zentao-api';

const image = await readImageFile('/sub-path/index.php?m=file&f=read&fileID=298&t=png', { client });
if (image) {
  // 若附件元数据的 extension 是 webp，文件名为 298.webp，MIME 类型为 image/webp。
  const { filename, contentType, data } = image;
  console.log(filename, contentType, data.byteLength);
}
```

用 `extractFileIdsFromHtml(html, siteUrl)` 处理整段富文本。它按 `<img>` 的出现顺序返回匹配的 `[imgSrc, zentaoFileID]`，保留重复引用。返回的 `src` 是 HTML 实体解码后的属性值。没有匹配图片时返回 `[]`。

```ts
import { extractFileIdsFromHtml } from 'zentao-api';

const html = '<img src="/file-read-298.png"><img src="/?m=file&amp;f=read&amp;fileID=42">';
const images = extractFileIdsFromHtml(html, 'https://example.com/zentao');
// [['/file-read-298.png', 298], ['/?m=file&f=read&fileID=42', 42]]
```

浏览器通过解析器提供用户选中的 File 或 Blob：

```ts
const file = fileInput.files![0];
await request('story/change', {
  id: 1001,
  title: '登录需求',
  spec: '<img src="image-1" alt="screenshot.png">',
}, {
  fileResolver: { 'image-1': { blob: file, name: 'screenshot.png' } },
});
```

解析器也可以是同步或异步函数，接收 `{path, name}`，返回字符串路径、`{path, name?}`、`{blob, name?}` 或 `{url, name?}`。例如：

```ts
import { setGlobalOptions, type FileResolver } from 'zentao-api';

const fileResolver: FileResolver = async ({ path, name }) => {
  const blob = await loadLocalAttachment(path);
  return { blob, name };
};

setGlobalOptions({
  fileResolver,
  continueOnFileResolveError: true,
  onFileError: warning => console.warn(warning.stage, warning.field, warning.path, warning.message),
});
```

`loadLocalAttachment` 由应用提供。单次请求的同名选项覆盖全局配置，解析器对象整体替换。SDK 按引用逐个调用解析器，在首次上传前完成解析。

文件名优先取图片的 `alt`，再取来源路径中的文件名。映射依次按引用路径、文件名查找自身属性；映射值为字符串时用命中的 key 作文件名。函数返回值或对象值未指定名称时沿用输入名称。

HTTP(S)、协议相对 URL 和已有禅道图片链接直接保留。没有解析器时，`image-1`、`images/a.png`、`/uploads/a.png` 等原始引用按原样提交。解析器也可以返回网络 URL 直接替换图片地址。

### 上传与对象保存

有图片需要上传时，SDK 为本次保存生成一个随机 `uid`。同一对象的各个富文本字段共用这个值。每张新图片通过 `POST /files?uid=X&extra=editor` 的 multipart 字段 `file` 上传，随后对象写请求在 JSON 体中提交同一个 `uid`。服务端在保存对象时绑定整批图片。相同来源和文件名在一次请求中只上传一次，各图片依次上传，沿用 `maxUploadBytes` 的单文件限制。

手动预上传的图片可以与自动上传的图片共用同一批次。`params.data.uid` 优先于 `params.uid`。显式值只接受字母、数字、下划线和连字符，`0`、`1`、`apiv2` 和 `used` 为保留值。每个对象使用独立的值，上传和保存期间使用同一个 Token。已有图片 URL 或文件 ID 也可以配合显式 `uid` 保存。

`uid` 绑定要求 `23.0 / biz14.0 / max9.0 / ipd6.0` 或更新版本，并且部署须包含服务端提交 `0a4de3a66f5` 或等效修复。较早构建会覆盖客户端提供的 `uid`。服务端按批次绑定全部上传，只有需要归属到该对象的图片才应使用这个值。

调用方可在读取本地或会话图片之前查询版本能力。已知版本可直接传入，缺省时使用全局版本或客户端的站点配置缓存。`forceRefreshConfig: true` 使用实际站点版本。配置读取失败默认抛错，显式允许 `skipVersionCheckOnConfigError` 时返回 `undefined`，表示版本未知。

```ts
import { supportsFileBinding } from 'zentao-api';

const canBind = await supportsFileBinding({ client });
const ipdSupported = await supportsFileBinding({ version: 'ipd6.0' }); // true，无需请求
```

### 失败与恢复

- 解析器抛错、映射未命中或返回无效来源时，默认在首次上传前抛出 `E_FILE_RESOLVE_FAILED`。设置 `continueOnFileResolveError: true` 后，仅将失败的 `<img>` 替换为原 `alt` 的纯文本，缺少说明时使用原路径。文本会按 HTML 转义，其余图片继续处理。例如 `spec` 中的 `<img src="chat/login.png" alt="登录截图">` 会保存为“登录截图”，对应警告带有 `stage: 'resolve'`、`field: 'spec'` 和 `path: 'chat/login.png'`。
- 上传或读取本地图片失败时，默认保留原 `src`，把错误写入 `alt` 并继续保存。设置 `continueOnFileUploadError: false` 可中止保存。
- 提交前中止，或服务端明确拒绝保存时，SDK 清理本次请求新上传的图片。预上传图片和已有文件 ID 由调用方管理。清理失败时，`cleanup` 警告包含 `uid`、原始图片路径和已知的文件 ID。
- 传输中断、超时或保存响应无法确认时，SDK 保留图片。异常的 `details.uid` 和 `details.fileIDs` 可用于查询对象状态及文件归属，再决定是否重试或清理。使用 `raw: true` 时，已收到的回执原样返回，通过 `onWriteOutcome` 区分写入结果。

普通响应通过 `fileWarnings` 提供警告。`onFileError` 可用于普通请求和 `raw: true` 的请求，接收 `resolve`、`upload` 和 `cleanup` 阶段的通知。

## 限制返回列表数量

`limit` 只影响 SDK 归一化后的 `data` 数组，不改变服务端返回页大小。

```ts
const bugs = await request(
  'bug/list',
  { productID: 1, recPerPage: 100 },
  { limit: 10 },
);

console.log(bugs.data);
```

## 把服务端失败响应转为异常

`request()` 默认按原样返回 `{ status: "fail" }` 响应；启用 `throwOnFail` 后会抛出 `E_API_FAILED`。

`product/create`、`product/update`、`feedback/close`、`bug/confirm` 还会校验响应 JSON。即使 HTTP 为 200，PHP 警告、SQL 错误文本或空响应也会返回失败；原始文本保存在 `raw.responseText`，使用 `raw: true` 时位于返回对象的 `responseText`。异常响应可能发生在部分字段已写入之后，应先回读对象再决定是否重试。

```ts
import { request, ZentaoError } from 'zentao-api';

try {
  await request('bug/resolve', { bugID: 1001, resolution: 'fixed' }, { throwOnFail: true });
} catch (error) {
  if (error instanceof ZentaoError && error.code === 'E_API_FAILED') {
    console.error(error.message);
    console.error(error.details); // 原始归一化响应
  }
}
```

## 收窄响应数据类型

`request<T>()` 的泛型参数会落到 `ResponseData<T>.data`，可在调用点直接收窄业务字段类型。

```ts
interface ProductSummary {
  id: number;
  name: string;
}

const result = await request<ProductSummary[]>('product/list', {});
result.data?.forEach((product) => console.log(product.name));
```
