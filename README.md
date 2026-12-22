# zentao-api

[![npm version](https://img.shields.io/npm/v/zentao-api)](https://www.npmjs.com/package/zentao-api)
[![Node.js](https://img.shields.io/node/v/zentao-api)](https://nodejs.org)
[![license](https://img.shields.io/npm/l/zentao-api)](https://github.com/easysoft/zentao-api/blob/main/LICENSE)

Browser & Node.js SDK for [ZenTao](https://www.zentao.net) (禅道) API v2.

`zentao-api` 是一个 JavaScript/TypeScript SDK，提供底层 REST 客户端和基于模块注册表的高阶请求接口，可运行在 Node.js 18+、Bun、浏览器打包工具及 CDN/script 标签环境中。

[快速开始](#快速开始) · [调用方式](#两种调用方式) · [常见任务](#常见任务) · [浏览器](#浏览器) · [完整文档](#文档)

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
# 或
bun add zentao-api
```

包采用 ESM，并自带 TypeScript 类型定义。Node.js 需要 18 或更高版本。

## 快速开始

通过 `ZentaoClient.init()` 配置全局客户端，再使用高阶 `request()` 调用内置模块：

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

`baseUrl` 填写禅道站点根地址，SDK 会自动拼接 `/api.php/v2`，并在后续请求中注入 `Token` 请求头。

没有 token 时，可以先用账号密码登录：

```ts
const client = ZentaoClient.init({ baseUrl: 'https://zentao.example.com' });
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
const bugs = await request('bug/list', { productID: 1, browseType: 'unclosed' });

// 也可以显式指定作用域：
const projectBugs = await request('bug/list', { scope: 'projects', scopeID: 8 });
```

`request()` 返回以下结构：

```ts
interface ResponseData<T> {
  status: 'success' | 'fail';
  message?: string;
  data?: T;
  resultObjectType?: string; // 结果对象的资源类型，例如 'product'
  fileWarnings?: FileWarning[];
  pager?: { total: number; page: number; recPerPage: number };
}
```

需要完整的服务端响应时，传入 `{ raw: true }`，SDK 会跳过响应归一化、本地数据处理和 `throwOnFail`。

### 底层 REST 客户端

```ts
import { ZentaoClient } from 'zentao-api';

const client = new ZentaoClient({
  baseUrl: 'https://zentao.example.com',
  token: 'your-token',
  timeout: 10_000,
});

const products = await client.get('/products');
const created = await client.post('/products', { name: '新产品' });
```

通用的 `client.request()` 还支持自定义请求头、查询参数、`AbortSignal`、`FormData`，以及 `text`、`arrayBuffer`、`blob`、`response` 等响应类型。

## 常见任务

### 只更新部分字段

禅道的更新接口可能用空值覆盖没有提交的字段。只修改部分字段时，请启用 `autoFill`，SDK 会先读取当前对象，再补齐未传入的字段：

```ts
await request('product/update', { id: 1, name: '新名称' }, { autoFill: true });
```

`autoFill` 默认关闭，也可以通过 `setGlobalOptions({ autoFill: true })` 全局启用。[适用范围](https://github.com/easysoft/zentao-api/blob/main/docs/guide/installation.md#只更新部分字段)

### 筛选和排序返回数据

下面的处理只作用于 SDK 返回的 `data`，不会改变服务端数据：

```ts
const bugs = await request('bug/list', { productID: 1, recPerPage: 100 }, {
  filter: ['status=active,pri>=2'],
  search: ['登录'],
  sort: 'pri:desc,id:asc',
  limit: '10',
  pick: ['id', 'title', 'pri'],
});
```

过滤语法和处理顺序见[本地数据处理](https://github.com/easysoft/zentao-api/blob/main/docs/guide/data-processing.md)。需要逐页读取时使用 `iteratePages()`，见[按需翻页](https://github.com/easysoft/zentao-api/blob/main/docs/guide/examples.md#按需翻页)。

### 上传和读取附件

```ts
import { readFile, request } from 'zentao-api';

// Node.js/Bun 可传本地路径，浏览器中请传 File 或 Blob。
const uploaded = await request('file/create', {
  file: '/tmp/report.pdf',
  extra: '',
  objectType: 'story',
  objectID: 1,
});

const file = await readFile(42); // 附件 ID，也支持附件链接
console.log(file.filename, file.contentType, file.data.byteLength);
```

普通附件请指定 `extra: ''`，省略时默认为 `'editor'`。单个文件默认限制为 50 MiB，可通过 `maxUploadBytes` 调整。

`readFile()` 需要禅道 `22.5 / biz14.0 / max9.0 / ipd6.0` 或更高版本。文件链接、流式下载和权限要求见[上传附件与下载二进制](https://github.com/easysoft/zentao-api/blob/main/docs/guide/examples.md#上传附件与下载二进制)，在正文中引用附件见[生成附件读取和下载链接](https://github.com/easysoft/zentao-api/blob/main/docs/guide/examples.md#生成附件读取和下载链接)。

### 写入富文本和图片

HTML 字段中的图片可以引用本地文件，也可以用 `file:42` 引用已有的禅道图片。SDK 会先上传本地图片，再保存对象：

```ts
await request('story/change', {
  id: 1001,
  title: '登录需求',
  spec: '<img src="file:///tmp/screenshot.png" alt="登录截图">',
}, {
  continueOnFileUploadError: false,
});
```

图片上传失败时，SDK 默认把错误写入 `alt` 并继续保存对象。上例改为中止保存。

浏览器通过 `fileResolver` 提供图片，见 [HTML 富文本图片](https://github.com/easysoft/zentao-api/blob/main/docs/guide/examples.md#html-富文本图片)。提交 Markdown 时使用 `renderMarkdown` 回调，见[用 Markdown 写入富文本](https://github.com/easysoft/zentao-api/blob/main/docs/guide/examples.md#用-markdown-写入富文本)。

### 保存登录信息

启用 `persistProfiles` 后，登录成功时会保存 Profile，下次可以直接恢复：

```ts
import { ZentaoClient, setGlobalOptions } from 'zentao-api';

setGlobalOptions({ persistProfiles: true });
await ZentaoClient.init({ baseUrl: 'https://zentao.example.com' }).login('admin', 'password');

// 下次启动时恢复，并设为 request() 使用的全局客户端。
setGlobalOptions({ client: await ZentaoClient.fromProfile() });
```

Node.js 和 Bun 将 Profile 保存在 `~/.config/zentao/zentao.json`，浏览器使用 `localStorage`。其中包含可直接调用 API 的 token，请按敏感凭据保护。[管理 Profile](https://github.com/easysoft/zentao-api/blob/main/docs/guide/profiles-and-errors.md)

## 配置

全局选项通过 `setGlobalOptions()` 设置，优先级通常为：单次调用选项 > 全局选项 > 客户端默认值。

```ts
import { setGlobalOptions } from 'zentao-api';

setGlobalOptions({ recPerPage: '50', timeout: 30_000, throwOnFail: true });
```

- [客户端和全局选项](https://github.com/easysoft/zentao-api/blob/main/docs/guide/installation.md)：完整选项列表，包括超时和自签名证书。
- [禅道版本检查](https://github.com/easysoft/zentao-api/blob/main/docs/guide/profiles-and-errors.md#服务器配置与版本检查)：高阶 `request()` 会先检查动作要求的最低禅道版本，不满足时抛出 `E_UNSUPPORTED_ZENTAO_VERSION`。
- [操作辅助工具标记](https://github.com/easysoft/zentao-api/blob/main/docs/guide/installation.md#操作辅助工具标记)：通过 `actionAssistant` 在禅道操作日志中标明调用工具。
- [模块注册表与扩展](https://github.com/easysoft/zentao-api/blob/main/docs/guide/module-registry.md)：查询内置动作和参数，注册自定义模块，或修改已有动作。

## 错误处理

HTTP、网络、超时、参数、模块解析和 Profile 错误会统一抛出带稳定错误码的 `ZentaoError`：

```ts
import { request, ZentaoError } from 'zentao-api';

try {
  await request('bug/resolve', { bugID: 1001, resolution: 'fixed' }, { throwOnFail: true });
} catch (error) {
  if (error instanceof ZentaoError) {
    console.error(error.code);    // 例如 E_HTTP_ERROR、E_TIMEOUT
    console.error(error.message);
    console.error(error.details);
  }
}
```

禅道返回 `{ status: "fail" }` 属于业务失败，默认仍作为 `ResponseData` 返回。启用单次或全局 `throwOnFail` 后，才会抛出 `E_API_FAILED`。

写入请求超时或断线时，对象可能已经保存。重试前请查看 `error.writeOutcome`，见[判断对象是否已写入](https://github.com/easysoft/zentao-api/blob/main/docs/guide/profiles-and-errors.md#判断对象是否已写入)。

## 浏览器

Vite、Webpack、Rspack 等打包工具可以从包根导入，需要显式选择浏览器入口时使用 `zentao-api/browser`。

使用 script 标签时，浏览器全局包会将公共 API 暴露到 `window.ZentaoAPI`。请在地址中固定版本号，避免新版本直接影响线上页面：

```html
<script src="https://cdn.jsdelivr.net/npm/zentao-api@0.9.12/dist/browser/zentao-api.global.js"></script>
<script>
  const client = new window.ZentaoAPI.ZentaoClient({
    baseUrl: 'https://zentao.example.com',
    token: 'your-token',
  });
</script>
```

> 浏览器直连要求禅道服务器允许 CORS，并会向前端暴露 token；敏感场景请通过后端代理。`insecure` 仅适用于 Node.js，在浏览器中使用会抛出 `E_INSECURE_BROWSER`。

## 文档

- [快速开始](https://github.com/easysoft/zentao-api/blob/main/docs/guide/index.md)
- [安装与配置](https://github.com/easysoft/zentao-api/blob/main/docs/guide/installation.md)
- [运行环境](https://github.com/easysoft/zentao-api/blob/main/docs/guide/environments.md)
- [常见 API 示例](https://github.com/easysoft/zentao-api/blob/main/docs/guide/examples.md)
- [本地数据处理](https://github.com/easysoft/zentao-api/blob/main/docs/guide/data-processing.md)
- [Profile 与错误处理](https://github.com/easysoft/zentao-api/blob/main/docs/guide/profiles-and-errors.md)
- [模块注册表与扩展](https://github.com/easysoft/zentao-api/blob/main/docs/guide/module-registry.md)
- [SDK API Reference](https://github.com/easysoft/zentao-api/tree/main/docs/reference)
- [ZenTao 模块与动作列表](https://github.com/easysoft/zentao-api/tree/main/docs/zentao-api)
- [变更日志](https://github.com/easysoft/zentao-api/blob/main/CHANGES.md)

## 开发与贡献

欢迎提交 Issue 和 Pull Request。本仓库使用 [Bun](https://bun.sh) 1.5 开发：

```sh
bun install
bun run test    # 单元测试
bun run check   # 提交前的完整检查
```

开发命令、注册表更新和真实环境测试见 [CONTRIBUTING.md](https://github.com/easysoft/zentao-api/blob/main/CONTRIBUTING.md)。

## License

[MIT](https://github.com/easysoft/zentao-api/blob/main/LICENSE)
