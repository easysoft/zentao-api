[zentao-api](../index.md) / ReadFileOptions

# Interface: ReadFileOptions

读取任意附件，支持与 [resolveFileReference](../functions/resolveFileReference.md) 相同的文档和传输选项。

## Extends

- [`ResolveFileReferenceOptions`](ResolveFileReferenceOptions.md)

## Properties

| Property | Type | Description | Inherited from |
| ------ | ------ | ------ | ------ |
| <a id="property-actionassistant"></a> `actionAssistant?` | [`ActionAssistant`](../type-aliases/ActionAssistant.md) | 本次操作辅助工具标记；覆盖全局和客户端默认值，对象整体替换，undefined 表示继承，空字符串表示关闭。 | [`RequestOptions`](RequestOptions.md).[`actionAssistant`](RequestOptions.md#property-actionassistant) |
| <a id="property-client"></a> `client?` | [`ZentaoClient`](../classes/ZentaoClient.md) | 本次调用使用的客户端；优先级高于全局客户端。 | [`RequestOptions`](RequestOptions.md).[`client`](RequestOptions.md#property-client) |
| <a id="property-document"></a> `document?` | [`DataRecord`](../type-aliases/DataRecord.md) | 已取得的 doc/get 数据。指定 id 时须与图片地址中的文档一致。提供 html 可省去重新获取文档的请求。 | [`ResolveFileReferenceOptions`](ResolveFileReferenceOptions.md).[`document`](ResolveFileReferenceOptions.md#property-document) |
| <a id="property-forcerefreshconfig"></a> `forceRefreshConfig?` | `boolean` | 强制刷新服务器配置并用实际版本校验本次请求，优先于全局 version；不会改写全局版本。 | [`RequestOptions`](RequestOptions.md).[`forceRefreshConfig`](RequestOptions.md#property-forcerefreshconfig) |
| <a id="property-insecure"></a> `insecure?` | `boolean` | 本次调用 TLS 跳过证书验证选项；仅 Node.js 运行时支持。 | [`RequestOptions`](RequestOptions.md).[`insecure`](RequestOptions.md#property-insecure) |
| <a id="property-responsetype"></a> `responseType?` | [`FileResponseType`](../type-aliases/FileResponseType.md) | 默认 arrayBuffer。base64 返回纯文本。response 保留未消费的原始响应，调用方负责读完或取消。 | - |
| <a id="property-signal"></a> `signal?` | `AbortSignal` | 取消配置探测及后续请求。 | [`ResolveFileReferenceOptions`](ResolveFileReferenceOptions.md).[`signal`](ResolveFileReferenceOptions.md#property-signal) |
| <a id="property-skipversioncheckonconfigerror"></a> `skipVersionCheckOnConfigError?` | `boolean` | 配置网络或响应获取失败时跳过本次版本检查；优先于全局设置，默认 false，不忽略版本不匹配或格式错误。 | [`RequestOptions`](RequestOptions.md).[`skipVersionCheckOnConfigError`](RequestOptions.md#property-skipversioncheckonconfigerror) |
| <a id="property-timeout"></a> `timeout?` | `number` | 本次调用超时时间。 | [`RequestOptions`](RequestOptions.md).[`timeout`](RequestOptions.md#property-timeout) |
