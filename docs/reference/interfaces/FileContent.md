[zentao-api](../index.md) / FileContent

# Interface: FileContent\<T\>

已核对的附件元数据及指定格式的内容。

## Extends

- [`ResolvedFileReference`](ResolvedFileReference.md)

## Type Parameters

| Type Parameter | Default type |
| ------ | ------ |
| <a id="type-parameter-t"></a> `T` *extends* [`FileResponseType`](../type-aliases/FileResponseType.md) | [`FileResponseType`](../type-aliases/FileResponseType.md) |

## Properties

| Property | Type | Description | Inherited from |
| ------ | ------ | ------ | ------ |
| <a id="property-contenttype"></a> `contentType` | `string` | 根据扩展名推断，未知类型为 application/octet-stream。 | [`ResolvedFileReference`](ResolvedFileReference.md).[`contentType`](ResolvedFileReference.md#property-contenttype) |
| <a id="property-data"></a> `data` | `T` *extends* `"base64"` ? `string` : `T` *extends* `"blob"` ? `Blob` : `T` *extends* `"response"` ? `Response` : `ArrayBuffer` | - | - |
| <a id="property-extension"></a> `extension?` | `string` | - | [`ResolvedFileReference`](ResolvedFileReference.md).[`extension`](ResolvedFileReference.md#property-extension) |
| <a id="property-fileid"></a> `fileID` | `number` | - | [`ResolvedFileReference`](ResolvedFileReference.md).[`fileID`](ResolvedFileReference.md#property-fileid) |
| <a id="property-filename"></a> `filename` | `string` | 建议文件名。保留标题的末级名称，必要时补上扩展名。 | [`ResolvedFileReference`](ResolvedFileReference.md).[`filename`](ResolvedFileReference.md#property-filename) |
| <a id="property-gid"></a> `gid?` | `string` | - | [`ResolvedFileReference`](ResolvedFileReference.md).[`gid`](ResolvedFileReference.md#property-gid) |
| <a id="property-objectid"></a> `objectID?` | `number` | - | [`ResolvedFileReference`](ResolvedFileReference.md).[`objectID`](ResolvedFileReference.md#property-objectid) |
| <a id="property-objecttype"></a> `objectType?` | `string` | - | [`ResolvedFileReference`](ResolvedFileReference.md).[`objectType`](ResolvedFileReference.md#property-objecttype) |
| <a id="property-size"></a> `size?` | `number` | 服务端声明的字节数。 | [`ResolvedFileReference`](ResolvedFileReference.md).[`size`](ResolvedFileReference.md#property-size) |
| <a id="property-title"></a> `title?` | `string` | - | [`ResolvedFileReference`](ResolvedFileReference.md).[`title`](ResolvedFileReference.md#property-title) |
