# zentao-api

[![npm version](https://img.shields.io/npm/v/zentao-api)](https://www.npmjs.com/package/zentao-api)
[![Node.js](https://img.shields.io/node/v/zentao-api)](https://nodejs.org)
[![license](https://img.shields.io/npm/l/zentao-api)](https://github.com/easysoft/zentao-api/blob/main/LICENSE)

Browser & Node.js SDK for [ZenTao](https://www.zentao.net) (禅道) API v2.

`zentao-api` 是一个 JavaScript/TypeScript SDK，提供底层 REST 客户端和基于模块注册表的高阶请求接口，可运行在 Node.js 18+、Bun、浏览器打包工具及 CDN/script 标签环境中。

[快速开始](#快速开始) · [调用方式](#两种调用方式) · [浏览器](#浏览器) · [完整文档](#文档)

## 特性

- 两层 API：使用 `ZentaoClient` 直接调用 REST 路径，或使用 `request("module/action")` 自动组装路径、查询参数和请求体。
- 完整类型提示：内置请求名、参数和 `data` 返回值可由 TypeScript 自动推导。
- 统一响应结构：自动提取业务数据和分页信息，稳定返回 `ResponseData<T>`。
- 覆盖禅道常用模块：产品、项目、执行、需求、任务、Bug、测试、版本、发布等。
- 内置本地数据处理：支持转换、过滤、搜索、排序、限制数量和字段摘取。
- 富文本图片支持本地文件、Blob 和已有禅道文件 ID，上传的图片随对象保存一起绑定。
- 可扩展模块注册表、持久化 Profile、稳定错误码及 Node.js 自签名证书支持。

## 安装

```sh
npm install zentao-api
```

使用 Bun：

```sh
bun add zentao-api
```

包采用 ESM，并自带 TypeScript 类型定义。Node.js 需要 18 或更高版本。

## 快速开始

推荐通过 `ZentaoClient.init()` 配置全局客户端，再使用高阶 `request()` 调用内置模块：

```ts
import { ZentaoClient, request } from 'zentao-api';

ZentaoClient.init({
  baseUrl: 'https://zentao.example.com',
  token: 'your-token',
});

const result = await request('product/list', {
  browseType: 'all',
  recPerPage: 20,
  pageID: 1,
});

console.log(result.data);         // 产品列表
console.log(result.pager?.total); // 总记录数
```

`baseUrl` 填写禅道站点根地址；SDK 会自动拼接 `/api.php/v2`，并在后续请求中注入 `Token` 请求头。

### 使用账号密码登录

没有 token 时，可以先登录。`ZentaoClient.init()` 返回的实例同时也是 `request()` 使用的全局客户端：

```ts
import { ZentaoClient, request } from 'zentao-api';

const client = ZentaoClient.init({
  baseUrl: 'https://zentao.example.com',
});

await client.login('admin', 'password');

const products = await request('product/list');
```

请从环境变量或安全配置中读取账号、密码和 token，不要将凭据提交到代码仓库。

## 两种调用方式

| 调用方式 | 适合场景 | 返回值 |
| --- | --- | --- |
| `request("module/action")` | 调用注册表中的禅道 API，列表请求读取指定的一页 | 统一的 `ResponseData<T>` |
| `ZentaoClient` | 调用尚未注册的路径、上传文件或读取二进制响应 | 禅道原始响应体 |

### 高阶模块请求

请求名支持三种写法：

```ts
await request('product');      // product/list
await request('product/list'); // 显式动作名
await request('product/1');    // product/get，且对象 ID 为 1
```

带作用域的列表可以传产品、项目或执行 ID，SDK 会自动选择实际路径：

```ts
const bugs = await request('bug/list', {
  productID: 1,
  browseType: 'unclosed',
});

// 也可以显式指定作用域：
const projectBugs = await request('bug/list', {
  scope: 'projects',
  scopeID: 8,
});
```

单次调用选项会覆盖全局选项。下面的处理只作用于 SDK 返回的 `data`，不会改变服务端数据：

```ts
const bugs = await request(
  'bug/list',
  { productID: 1, recPerPage: 100 },
  {
    filter: ['status=active,pri>=2'],
    search: ['登录'],
    sort: 'pri:desc,id:asc',
    limit: '10',
    pick: ['id', 'title', 'pri'],
  },
);
```

更多过滤语法和处理顺序见[本地数据处理指南](https://github.com/easysoft/zentao-api/blob/main/docs/guide/data-processing.md)。

需要逐页读取时，用 `for await (const page of iteratePages(name, params, options))`。每次迭代才请求一页，找到目标后可用 `break` 提前结束。本地筛选可以使 `page.data` 为空，SDK 仍按服务端 `pager` 推进。[按需翻页示例](https://github.com/easysoft/zentao-api/blob/main/docs/guide/examples.md#按需翻页)

### 统一返回结构

除非启用 `raw`，`request()` 始终返回以下结构：

```ts
interface ResponseData<T> {
  status: 'success' | 'fail';
  message?: string;
  data?: T;
  resultObjectType?: string;
  fileWarnings?: FileWarning[];
  pager?: {
    total: number;
    page: number;
    recPerPage: number;
  };
}
```

内置请求会自动推导参数和数据类型；自定义调用也可以显式收窄 `data`：

```ts
interface ProductSummary {
  id: number;
  name: string;
}

const result = await request<ProductSummary[]>('product/list', {});
result.data?.forEach((product) => console.log(product.name));
console.log(result.resultObjectType); // 'product'
```

`resultObjectType` 标识结果对象的 SDK 资源类型。成功返回对象或列表时提供，空列表也保留；失败、无统一类型或动态参数无法解析时省略。`{id}` 可以标注类型，仅返回状态或消息的内置接口不标注。筛选、摘取和转换保留 action 声明的类型，不改写业务记录内的 `objectType`。

需要完整服务端响应时，传入 `{ raw: true }`。此时会跳过响应归一化、本地数据处理和 `throwOnFail`：

```ts
const raw = await request('product/list', {}, { raw: true });
```

### 读取附件

`readFile()` 支持数字 ID、`file:ID`、本站读取或下载链接（含 Bug 正文截图）和协同文档图片链接。最低版本为 `22.5 / biz14.0 / max9.0 / ipd6.0`。开源版 22.5～22.7 使用附件下载接口，需要附件下载权限。23.0 起使用附件读取接口。

```ts
import { readFile, resolveFileReference } from 'zentao-api';

const info = await resolveFileReference('file:42', { client });
console.log(info.filename, info.contentType, info.size);

const file = await readFile('file-download-42.html', { client, responseType: 'blob' });
console.log(file.data.size);

// 大文件按需读取原始响应体，不将整个文件载入内存。
const { data: response } = await readFile(42, { client, responseType: 'response' });
if (response.body) await response.body.pipeTo(destination); // destination 为调用方提供的 WritableStream
```

只做本地识别时用 `parseFileReference(source, client.siteUrl)`，可从 `zentao-api/url` 单独导入。只查元数据时用 `resolveFileReference()`。两种高阶请求都接受 `document` 和 `signal`，已有文档数据时可直接传入 `doc/get` 的 `data`。

生成正文中的图片地址或下载链接时，用 [`createFileLink`](https://github.com/easysoft/zentao-api/blob/main/docs/guide/examples.md#生成附件读取和下载链接) 按站点配置生成 URL。

```ts
import { createFileLink } from 'zentao-api';

const src = await createFileLink(298, { client, method: 'read', relative: true });
const href = await createFileLink(312, { client, method: 'download' });
```

### 上传附件

Node.js/Bun 可以直接把本地文件路径交给高阶 `request()`；SDK 会根据模块注册表构造 `multipart/form-data`。浏览器中请传 `File` 或 `Blob`，不能传本地路径。

不关联业务对象时，可省略 `objectType` 和 `objectID`。

```ts
const uploaded = await request('file/create', {
  file: '/tmp/zentao-api-upload.txt',
  extra: '',
  objectType: 'story',
  objectID: 1,
});

console.log(uploaded.data?.id, uploaded.data?.url);
```

普通附件请指定 `extra: ''`、`objectType` 和 `objectID`。在支持批次绑定的禅道版本上，SDK 为每次这样的上传单独生成 `uid`，避免同一会话随后保存其他对象时改变附件归属。省略 `extra` 时仍默认为 `'editor'`。

单个本地文件或 Blob 默认限制为 50 MiB；可通过单次调用选项 `maxUploadBytes` 调整。

### 用 Markdown 写入富文本

`request()` 的 `renderMarkdown` 选项接受同步或异步渲染回调。SDK 在 `autoFill` 前只转换显式提交的富文本字段，优先取 `params.data`，保留空字符串和已有 HTML。协同文档的 `content` 默认保留 Markdown，显式指定 `contentType: 'html'` 后参与渲染。[调用示例](https://github.com/easysoft/zentao-api/blob/main/docs/guide/examples.md#用-markdown-写入富文本)

### HTML 富文本中的图片

高阶请求处理 HTML 字段中的 `<img src>`。Node.js/Bun 可以引用本地图片，也可以用 `file:42` 引用已有禅道图片。

```ts
const result = await request('story/change', {
  id: 1001,
  title: '登录需求',
  spec: '<img src="file:///tmp/screenshot.png" alt="screenshot.png">',
}, {
  continueOnFileUploadError: false,
});
```

浏览器使用 `fileResolver` 把 HTML 中的标识映射为 Blob，例如 `fileResolver: { 'image-1': { blob: file, name: 'image.png' } }`。网络链接直接保留。没有解析器时，普通相对地址和自定义标识按原样提交。

解析失败默认在上传前中止。设置 `continueOnFileResolveError: true` 后，SDK 将缺图替换为原 `alt` 的纯文本，没有说明时取原路径，然后继续保存正文。每条解析警告包含原富文本字段 `field` 和原图片路径 `path`。

创建或修改对象时，SDK 为本次上传生成唯一的 `uid`。同一 Token 下的图片上传和对象保存共用这个值，服务端在保存时绑定图片。也可以传入手动预上传时使用的 `uid`。同一客户端在一次登录期间会拒绝把显式批次用于不同对象。`<a>` 的属性和文字原样提交，其中嵌套的图片照常处理。

使用 `await supportsFileBinding({ client })` 可在加载图片前判断当前版本是否支持 `uid` 绑定。最低版本为 `23.0 / biz14.0 / max9.0 / ipd6.0`，部署须包含服务端提交 `0a4de3a66f5` 或等效修复。

默认在上传失败时把错误写入图片 `alt`，继续保存对象。设置 `continueOnFileUploadError: false` 可中止保存并清理本次已上传的图片。通过 `fileWarnings` 或 `onFileError` 查看警告，`raw: true` 时使用回调。[富文本图片与失败恢复](https://github.com/easysoft/zentao-api/blob/main/docs/guide/examples.md#html-富文本图片)

### 底层 REST 客户端

`ZentaoClient` 适合直接调用 API v2 路径：

```ts
import { ZentaoClient } from 'zentao-api';

const client = new ZentaoClient({
  baseUrl: 'https://zentao.example.com',
  token: 'your-token',
  timeout: 10_000,
});

const products = await client.get('/products');
const product = await client.get('/products/1');
const created = await client.post('/products', { name: '新产品' });
```

通用 `client.request()` 还支持自定义请求头、查询参数、`AbortSignal`、`FormData`，以及 `text`、`arrayBuffer`、`blob`、`response` 等响应类型。

## 配置

### 客户端选项

| 选项 | 类型 | 说明 |
| --- | --- | --- |
| `baseUrl` | `string` | 禅道站点根地址；SDK 自动处理 `/api.php/v2`。 |
| `token` | `string` | 禅道 API Token；也可稍后通过 `login()` 获取。 |
| `actionAssistant` | `ActionAssistant` | 操作辅助工具标记，支持字符串或 `{ name, info? }`，默认不发送。 |
| `timeout` | `number` | 默认请求超时时间，单位为毫秒，默认 `10000`。 |
| `insecure` | `boolean` | 跳过 TLS 证书校验，仅支持 Node.js 运行时。 |

### 全局选项

```ts
import { setGlobalOptions } from 'zentao-api';

setGlobalOptions({
  recPerPage: '50',
  limit: '20',
  timeout: 30_000,
  throwOnFail: true,
  autoFill: false,
});
```

常用全局选项包括 `client`、`version`、`actionAssistant`、`recPerPage`、`limit`、`relative`、`timeout`、`insecure`、`persistProfiles`、`skipVersionCheckOnConfigError`、`throwOnFail` 和 `autoFill`。优先级通常为：单次调用选项 > 全局选项 > 客户端默认值。`relative` 设置 `createLink()` 的链接形式，默认 `false`（完整网址），单次显式 `false` 可覆盖全局 `true`。

富文本图片选项 `fileResolver`、`continueOnFileResolveError`、`continueOnFileUploadError`、`onFileError` 支持单次请求和全局设置，单次优先。上传图片优先使用服务端返回的 URL。仅有文件 ID 时，SDK 使用站内相对路径。

### 操作辅助工具标记

`actionAssistant` 会设置 `ZenTao-Action-Assistant` 请求头，供已支持该功能的禅道服务端记录操作日志。可在客户端构造参数、全局选项或单次请求选项中配置：

```ts
setGlobalOptions({ actionAssistant: 'ZenTao CLI <zentao-cli 0.4.1>' });

await request('product/update', { id: 1, name: '新名称' }, {
  actionAssistant: { name: 'AI', info: 'zentao ipd_5.0' },
}); // 发送 ZenTao-Action-Assistant: AI <zentao ipd_5.0>

await client.put('/products/1', { name: '新名称' }, { actionAssistant: '' }); // 本次关闭标记
```

导出的 `ActionAssistant` 类型为 `string | { name: string; info?: string }`。对象字段会去除首尾空白，`info` 为空或缺省时只发送名称；名称必须非空，两个字段都不能包含尖括号或控制字符，否则抛出 `E_INVALID_PARAM`。字符串直接作为头值，最终头值沿用原生 `Headers` 校验，不额外编码或截断；不能直接发送中文等非 Latin-1 字符。

优先级为：单次 `actionAssistant` > 单次 `headers` 中的同名头 > 全局配置 > 客户端默认值。对象整体覆盖；`undefined` 表示继承，`''` 表示关闭标记。配置不会保存到 profile，单次覆盖不会改变默认值。登录、上传及内部预取请求也会携带有效标记，匿名 `getZentaoConfig()` 探测不携带。

浏览器跨域使用时，服务端的 CORS 请求头允许列表需要包含 `ZenTao-Action-Assistant`。

### 禅道版本检查

高阶 `request()` 会在发送业务请求前检查 Action 的必填 `minVersion`。四个系列分别比较，例如 `22.5`、`biz13.5`、`max8.5`、`ipd5.5`；支持点分数字正式版本，暂不支持 alpha、beta、rc 等后缀。底层 `client.get/post/request` 不检查 Action 版本。

```ts
setGlobalOptions({ version: 'biz13.5' });
await request('story/getGrades'); // 直接使用全局版本，无需获取配置
await request('story/getGrades', {}, { forceRefreshConfig: true }); // 用服务器实际版本校验本次请求

const config = await client.getZentaoConfig(); // 复用有效缓存，缺失或过期时获取
const freshConfig = await client.getZentaoConfig({ forceRefresh: true });
```

`getZentaoConfig()` 只需站点地址，无需登录或 profile；未提供 Token 或 Token 已过期时都可调用。请求不发送 API Token，浏览器中还会显式省略 Cookie 等凭据，因此可以在登录前查询版本：

```ts
const siteClient = new ZentaoClient('https://zentao.example.com');
const { version } = await siteClient.getZentaoConfig();
```

强制刷新不会改写全局 `version`。未指定全局版本时，使用不超过 24 小时的缓存；缓存缺失、过期或时间异常时访问站点根地址的 `/?mode=getconfig`。登录验证成功后也会强制获取一次，即使已设置全局版本。

配置获取失败默认停止调用；可以通过全局或单次 `skipVersionCheckOnConfigError: true` 跳过本次检查。该选项不忽略版本不匹配、版本格式错误、取消或 profile 存储错误。版本不匹配抛出 `E_UNSUPPORTED_ZENTAO_VERSION`。

### 持久化 Profile

`login()` 默认不会自动写入 Profile。先启用 `persistProfiles`，登录成功后才会保存站点、账号、token、客户端配置，以及 `serverConfig` 和获取时间 `serverConfigFetchedAt`：

```ts
import { ZentaoClient, setGlobalOptions } from 'zentao-api';

setGlobalOptions({ persistProfiles: true });

const client = ZentaoClient.init({
  baseUrl: 'https://zentao.example.com',
});

await client.login('admin', 'password');
```

后续可以恢复当前 Profile；如需继续调用高阶 `request()`，再把恢复的客户端设为全局客户端：

```ts
const client = await ZentaoClient.fromProfile();
setGlobalOptions({ client });

// 或指定 profile key
const another = await ZentaoClient.fromProfile(
  'admin@https://zentao.example.com',
);

// 只读取并恢复，不切换当前 Profile、不更新使用时间、不写存储。
const isolated = await ZentaoClient.fromProfile(
  'admin@https://zentao.example.com', { activate: false },
);
```

| 环境 | 存储位置 |
| --- | --- |
| Node.js / Bun | `~/.config/zentao/zentao.json` |
| 浏览器 | `localStorage` |

Profile 包含可直接调用 API 的 token，请按敏感凭据保护其存储位置。

## 错误处理

HTTP、网络、超时、参数、模块解析和 Profile 错误会统一抛出带稳定错误码的 `ZentaoError`：

```ts
import { request, ZentaoError } from 'zentao-api';

try {
  await request('bug/resolve', {
    bugID: 1001,
    resolution: 'fixed',
  }, {
    throwOnFail: true,
  });
} catch (error) {
  if (error instanceof ZentaoError) {
    console.error(error.code);    // 例如 E_HTTP_ERROR、E_TIMEOUT
    console.error(error.message);
    console.error(error.details);
  }
}
```

禅道返回 `{ status: "fail" }` 属于业务失败，默认仍作为 `ResponseData` 返回；只有启用单次或全局 `throwOnFail` 后，才会抛出 `E_API_FAILED`。HTTP、网络和超时等传输层错误始终抛出异常。

## 浏览器

Vite、Webpack、Rspack 等打包工具可以从包根导入；需要显式选择浏览器入口时使用 `zentao-api/browser`：

```ts
import { ZentaoClient, request } from 'zentao-api/browser';
```

使用 script 标签时，UMD 构建会将公共 API 暴露到 `window.ZentaoAPI`：

```html
<script src="https://cdn.jsdelivr.net/npm/zentao-api@latest/dist/browser/zentao-api.global.js"></script>
<script>
  const client = new window.ZentaoAPI.ZentaoClient({
    baseUrl: 'https://zentao.example.com',
    token: 'your-token',
  });

  console.log(window.ZentaoAPI.VERSION);
</script>
```

> 浏览器直连要求禅道服务器允许 CORS，并会向前端暴露 token；敏感场景请通过后端代理。`insecure` 仅适用于 Node.js，在浏览器中使用会抛出 `E_INSECURE_BROWSER`。

## 模块注册表与扩展

可以在运行时查看 SDK 当前支持的模块、动作和参数：

```ts
import {
  getModule,
  getModuleAction,
  getModuleActionParams,
  getModuleNames,
  getObjectProps,
} from 'zentao-api';

const modules = getModuleNames();
const action = getModuleAction('bug', 'create');
const params = getModuleActionParams('bug', 'create');
const steps = getObjectProps('bug').steps; // { label: '重现步骤', type: 'text', textType: 'html', visibility: 2 }

const supported = getModule('story', { version: 'biz13.0' });
const unavailable = getModuleAction('story', 'getGrades', { version: 'biz13.0' }); // undefined
const supportedParams = getModuleActionParams('story', 'create', { version: 'biz13.0', roles: ['body'] });
```

模块查询只使用显式传入的 `version`，省略时返回当前完整定义，不受全局版本影响。过滤后没有动作的模块不返回。旧 Action 后续新增的参数仍按当前定义返回，不做参数级版本过滤。

Action 的 `resultObjectType` 支持三种定义，`getModuleAction()` 和 `exportRegistry()` 均保留它：

| 定义 | 含义 |
| --- | --- |
| `'bug'` | 固定的结果对象类型，不要求存在同名模块 |
| `null` | 无统一对象类型，并阻止默认推导 |
| `{param: 'relatedObjectType', map: {projectdeliverable: 'deliverable'}}` | 从最终调用参数读取类型，按映射转换；未命中时保留原值 |

省略时，在注册阶段为 `object` / `list` 动作补齐所属模块名，为其他形态补齐 `null`。动态规则读取 `beforeRequest` 执行后的 `params[param]`，要求是非空字符串。显式类型也适用于返回 `{id}` 的 `text` 动作。

内置类型沿用 SDK 资源名，如 `testcase`、`change` 和 `deliverable`。`my/profile` 返回 `user`，`product/repos` 返回 `repo`；`relation/list` 可能混合多种对象，整体类型为 `null`，可读取各条记录已有的 `objectType`。类型字段不保证 `getObjectProps()` 已收录该类型的字段词典。

生成定义的例外在 `scripts/zentao-api-map.json` 中配置 `resultObjectType`，再运行注册表生成器；同一 scoped-list 的各来源必须具有一致的有效类型。

未注册的 API 可以新增为自定义模块：

```ts
import { defineModules } from 'zentao-api';

defineModules({
  name: 'custom',
  actions: [
    {
      name: 'list',
      minVersion: ['22.0', 'biz13.0', 'max8.0', 'ipd5.0'],
      type: 'list',
      path: '/custom',
      resultGetter: 'items',
    },
  ],
});
```

只需修改已有动作的个别字段时，使用 `extendModuleAction()`；补丁对象会深度合并，数组会整体替换：

```ts
import { extendModuleAction } from 'zentao-api';

extendModuleAction('task', 'list', {
  path: '/executions/{executionID}/tasks',
  pathParams: { executionID: '执行 ID' },
});
```

`defineModuleActions()` 可追加或整体替换单个动作，`defineModules(module, { replace: true })` 可整体替换同名模块。请确保扩展代码在第一次调用 `request()` 前执行。

所有完整 Action 定义都必须包含非空的 `minVersion` 数组，同一系列不能重复。未列出的系列视为不支持。请按具体操作查询最低版本。用例库和任务工时模块支持 `22.0 / biz12.7.1 / max8.0 / ipd5.0` 起的版本。Biz 12.7.1 还支持 `testcase/get`、`testcase/update`、`testcase/delete` 以及 `task/get`、`task/start` 和 `task/finish`。

## 文档

- [快速开始](https://github.com/easysoft/zentao-api/blob/main/docs/guide/index.md)
- [安装与配置](https://github.com/easysoft/zentao-api/blob/main/docs/guide/installation.md)
- [常见 API 示例](https://github.com/easysoft/zentao-api/blob/main/docs/guide/examples.md)
- [Profile 与错误处理](https://github.com/easysoft/zentao-api/blob/main/docs/guide/profiles-and-errors.md)
- [SDK API Reference](https://github.com/easysoft/zentao-api/tree/main/docs/reference)
- [ZenTao 模块与动作列表](https://github.com/easysoft/zentao-api/tree/main/docs/zentao-api)
- [变更日志](https://github.com/easysoft/zentao-api/blob/main/CHANGES.md)

## 开发与贡献

本仓库使用 [Bun](https://bun.sh) 1.5 开发和验证。请只用 Bun 安装依赖，以免生成额外 lockfile。

```sh
bun install
bun run test              # 单元测试，最多同时运行 4 个测试文件
bun run test:real         # 真实禅道环境集成测试
bun run lint:changed      # 检查本地改动
bun run lint              # 全量检查源码、脚本和测试
bun run typecheck         # 检查 SDK 源码类型
bun run typecheck:tests   # 同时检查测试和脚本的类型
bun run build             # 构建 ESM、类型声明和浏览器全局包
bun run docs:dev          # 生成并预览文档站
bun run check             # 测试、类型检查、增量 lint、注册表、构建、架构和冒烟测试
```

单独运行一个测试文件可用 `bun test tests/client.test.ts`。类型检查使用 `bun check --no-script`，避免触发同名的 `check` 脚本。

`bun run lint:changed` 默认检查相对 `HEAD` 变更的文件，包括暂存、未暂存和新增文件。检查整个分支可用 `LINT_BASE=origin/main bun run lint:changed`。CI 使用 PR 的目标提交或推送前的提交作为基准。无法比较时执行全量检查。两种模式都跳过自动生成的 `src/modules/generated.ts`。

`bun build --dts --no-bundle` 按源码目录生成 ESM 和类型声明，随后由 `scripts/build-browser.ts` 注入版本信息并生成浏览器全局包。TypeDoc 继续使用项目安装的 TypeScript 6。

`bun run test:real` 会依次读取 `.env.local` 和 `env.local`，已有环境变量优先，需要配置 `ZENTAO_URL`（或 `ZENTAO_BASE_URL`），以及 `ZENTAO_TOKEN` 或 `ZENTAO_ACCOUNT` / `ZENTAO_PASSWORD`。配置文件已被 Git 忽略，日志不输出密码或 Token。使用 `bun run test:real -- --keep-test-data` 可保留测试创建的数据，供排查失败场景。

认证后首先创建名称唯一的临时产品，需求、计划、项目、执行和其他业务数据均围绕该产品创建。场景独立执行，某个接口或断言失败后仍会继续其他场景；最后按依赖顺序清理，删除临时产品并通过产品列表确认删除结果。某条清理请求失败不会阻止后续清理，失败资源的 ID 会保存在报告中。默认 `bun test` 不会执行真实环境测试。

测试创建和更新项目时会复用现有 Scrum 项目的有效项目流程，也可通过 `ZENTAO_WORKFLOW_GROUP` 显式指定流程 ID。没有可复用流程时默认使用开源版的 `0`；付费版需要指定有效的流程 ID。

真实环境测试按场景执行，覆盖以下流程：

- 产品、项目集、项目、执行、计划，以及用户和团队成员维护。
- 研发需求、业务需求、用户需求、任务、Bug、测试用例和模块目录的增删改查、状态流转，以及产品/项目/执行范围的列表。
- 用例库管理、结构化导入和步骤回读，任务工时的登记、批量登记、编辑和删除，任务开始与完成时的剩余工时。
- 应用查询和修改、构建、测试单、发布、反馈、工单、转化操作和待办。
- 个人、团队、产品、项目四类文档空间中的文档库、目录、文档，以及个人工作列表、会议和自定义合同工作流。
- 过程裁剪、质量保证计划和检查、不符合项、机会、交付物、基线、变更、周报、对象关联、项目流程和资源日历。
- 独立临时工作流及其字段、动作、标签、子表、数据源、验证规则、配置、发布和状态流转。
- 数据库元数据及临时产品的只读 SQL 查询、知识库和知识详情/搜索、代码空间、绑定临时产品的代码库和一次性 SSH 公钥。

使用 Token 时仍需设置 `ZENTAO_ACCOUNT` 或 `ZENTAO_REVIEWER`，供负责人、成员和评审人字段使用。全局配置类接口使用本次运行创建的独立数据；只能读取的知识库、代码空间和报告分类会复用环境已有配置，环境中需有可读知识条目和已配置的 GitFox/向量检索服务。`--keep-test-data` 会保留新增场景的数据；原有生命周期场景中的“删除第二个任务”仍会执行，该模式不能作为完整删除覆盖的验收结果。

问题、风险、应用、代码库和 SSH 公钥没有注册删除 API，测试仍会执行这些写操作，并在报告的 `retainedResources` 中记录 ID 或名称，便于后续手工清理。SSH 私钥不会保存。临时产品仍按正常流程删除；测试应仅在允许这些操作的环境运行。

每次运行会输出接口统计并写入 `coverage/real-env.json`，同时在 `coverage/real-env/` 保留带时间戳的报告（均已被 Git 忽略）。报告列出已执行、成功、失败、尚未测试的动作及实际访问的不同路径，同时记录临时产品 ID、退出码、耗时、清理错误和未清理资源。动作只要出现一次失败就归入失败，即使另一组参数调用成功；接口成功也不代表后续场景断言通过，应同时检查退出码和 `passed`。

默认模式按当前注册表检查全部动作：接口失败、场景断言失败、清理失败或仍有未测试动作都会导致非零退出码。服务端模块缺失、工作流未发布、自定义必填字段、权限或外部服务异常均如实报错，不自动跳过。前置资源创建失败时，依赖它的动作会保留在 `untested` 中，不能计为通过；修复环境问题后重新运行验证。

模块注册表由 `data/zentao-openapi.json` 生成。请勿手动编辑 `src/modules/generated.ts`；更新规范后运行：

```sh
bun run scripts/update-registry.ts
bun run docs:generate
```

提交代码前请确保 `bun run check` 通过。欢迎提交 Issue 和 Pull Request。

## License

[MIT](https://github.com/easysoft/zentao-api/blob/main/LICENSE)
