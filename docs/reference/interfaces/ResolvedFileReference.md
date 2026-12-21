[zentao-api](../index.md) / ResolvedFileReference

# Interface: ResolvedFileReference

已核对附件 ID 和文档图片归属的元数据。省略服务端存储路径。

## Extended by

- [`FileContent`](FileContent.md)

## Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-contenttype"></a> `contentType` | `string` | 根据扩展名推断，未知类型为 application/octet-stream。 |
| <a id="property-extension"></a> `extension?` | `string` | - |
| <a id="property-fileid"></a> `fileID` | `number` | - |
| <a id="property-filename"></a> `filename` | `string` | 建议文件名。保留标题的末级名称，必要时补上扩展名。 |
| <a id="property-gid"></a> `gid?` | `string` | - |
| <a id="property-objectid"></a> `objectID?` | `number` | - |
| <a id="property-objecttype"></a> `objectType?` | `string` | - |
| <a id="property-size"></a> `size?` | `number` | 服务端声明的字节数。 |
| <a id="property-title"></a> `title?` | `string` | - |
