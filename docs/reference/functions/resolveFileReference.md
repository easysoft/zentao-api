[zentao-api](../index.md) / resolveFileReference

# Function: resolveFileReference()

> **resolveFileReference**(`source`, `options?`): `Promise`\<[`ResolvedFileReference`](../interfaces/ResolvedFileReference.md)\>

按附件 ID、链接或协同文档图片引用查询当前站点的文件信息，不读取文件内容。
文档复制后 GID 可能重复，先核对文档和 GID，必要时按目标文档内的图片标题查询并再次核对。

## Parameters

| Parameter | Type |
| ------ | ------ |
| `source` | [`FileReferenceSource`](../type-aliases/FileReferenceSource.md) |
| `options?` | [`ResolveFileReferenceOptions`](../interfaces/ResolveFileReferenceOptions.md) |

## Returns

`Promise`\<[`ResolvedFileReference`](../interfaces/ResolvedFileReference.md)\>

## Throws

无效引用抛出 E_INVALID_PARAM，无法确认文件归属抛出 E_FILE_REFERENCE_MISMATCH。
