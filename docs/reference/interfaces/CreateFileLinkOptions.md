[zentao-api](../index.md) / CreateFileLinkOptions

# Interface: CreateFileLinkOptions

用站点配置生成禅道页面链接。生成链接需要路由配置，无法跳过配置读取错误。

## Extends

- `Omit`\<[`ResolveFileReferenceOptions`](ResolveFileReferenceOptions.md), `"skipVersionCheckOnConfigError"`\>

## Properties

| Property | Type | Description | Inherited from |
| ------ | ------ | ------ | ------ |
| <a id="property-actionassistant"></a> `actionAssistant?` | [`ActionAssistant`](../type-aliases/ActionAssistant.md) | 本次操作辅助工具标记；覆盖全局和客户端默认值，对象整体替换，undefined 表示继承，空字符串表示关闭。 | [`RequestOptions`](RequestOptions.md).[`actionAssistant`](RequestOptions.md#property-actionassistant) |
| <a id="property-client"></a> `client?` | [`ZentaoClient`](../classes/ZentaoClient.md) | 本次调用使用的客户端；优先级高于全局客户端。 | [`RequestOptions`](RequestOptions.md).[`client`](RequestOptions.md#property-client) |
| <a id="property-document"></a> `document?` | [`DataRecord`](../type-aliases/DataRecord.md) | 已取得的 doc/get 数据。指定 id 时须与图片地址中的文档一致。提供 html 可省去重新获取文档的请求。 | [`ReadFileOptions`](ReadFileOptions.md).[`document`](ReadFileOptions.md#property-document) |
| <a id="property-forcerefreshconfig"></a> `forceRefreshConfig?` | `boolean` | 强制刷新服务器配置并用实际版本校验本次请求，优先于全局 version；不会改写全局版本。 | [`RequestOptions`](RequestOptions.md).[`forceRefreshConfig`](RequestOptions.md#property-forcerefreshconfig) |
| <a id="property-insecure"></a> `insecure?` | `boolean` | 本次调用 TLS 跳过证书验证选项；仅 Node.js 运行时支持。 | [`RequestOptions`](RequestOptions.md).[`insecure`](RequestOptions.md#property-insecure) |
| <a id="property-method"></a> `method?` | `"read"` \| `"download"` | 默认沿用输入链接的读取或下载方法，数字 ID 和文档图片默认使用 read。 | - |
| <a id="property-relative"></a> `relative?` | `boolean` | 返回站内路径。默认沿用 createLink 的全局设置，未设置时返回完整网址。 | - |
| <a id="property-signal"></a> `signal?` | `AbortSignal` | 取消配置探测及后续请求。 | [`ReadFileOptions`](ReadFileOptions.md).[`signal`](ReadFileOptions.md#property-signal) |
| <a id="property-timeout"></a> `timeout?` | `number` | 本次调用超时时间。 | [`RequestOptions`](RequestOptions.md).[`timeout`](RequestOptions.md#property-timeout) |
