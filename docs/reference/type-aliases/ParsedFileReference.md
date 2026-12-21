[zentao-api](../index.md) / ParsedFileReference

# Type Alias: ParsedFileReference

> **ParsedFileReference** = \{ `extension?`: `string`; `fileID`: `number`; `method?`: `"read"` \| `"download"`; `type`: `"file"`; \} \| \{ `docID`: `number`; `gid`: `string`; `type`: `"documentImage"`; \}

普通附件按数字 ID 定位，协同文档图片由文档 ID 和 GID 共同定位。
