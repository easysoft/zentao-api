[zentao-api](../index.md) / createFileLink

# Function: createFileLink()

> **createFileLink**(`source`, `options?`): `Promise`\<`string`\>

校验当前站点的附件并生成读取或下载链接。只查询文件信息和路由配置，不读取文件内容。
read 使用附件实际扩展名，download 使用 html 视图。输出不携带调用方的查询参数或登录凭据。

## Parameters

| Parameter | Type |
| ------ | ------ |
| `source` | [`FileReferenceSource`](../type-aliases/FileReferenceSource.md) |
| `options?` | [`CreateFileLinkOptions`](../interfaces/CreateFileLinkOptions.md) |

## Returns

`Promise`\<`string`\>

## Throws

无法确认文件、读取链接缺少有效扩展名或路由配置不完整时抛错。
