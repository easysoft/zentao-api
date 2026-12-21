[zentao-api](../index.md) / parseFileReference

# Function: parseFileReference()

> **parseFileReference**(`source`, `siteUrl?`): [`ParsedFileReference`](../type-aliases/ParsedFileReference.md) \| `undefined`

解析数字 ID、`file:ID`、禅道读取与下载链接或协同文档的 `file-ajaxQuery` 图片地址。此函数不发送请求。

## Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `source` | `string` \| `number` | 文件 ID 或引用。文档图片取地址中编码的 GID，忽略片段。 |
| `siteUrl?` | `string` | 站点根地址或 API v2 根地址。带域名的链接必须提供。传入后也会检查相对路径是否位于安装目录内。 |

## Returns

[`ParsedFileReference`](../type-aliases/ParsedFileReference.md) \| `undefined`

文件引用。地址无效、路由含糊或不属于指定站点时返回 `undefined`。
