[zentao-api](../index.md) / FileCreateParams

# Type Alias: FileCreateParams

> **FileCreateParams** = `Record`\<`string`, `unknown`\> & `object`

`request("file/create")` 的参数。

## Type Declaration

| Name | Type | Description |
| ------ | ------ | ------ |
| `extra?` | `string` | 附件标记，默认 editor（文档编辑器图片），23.0 / biz14.0 / max9.0 / ipd6.0 起支持；显式空字符串用于普通附件，其他值由服务端按空字符串处理。 |
| `file` | [`FileUploadSource`](FileUploadSource.md) | - |
| `objectID?` | `number` | - |
| `objectType?` | `"bug"` \| `"story"` \| `"task"` \| `"testcase"` \| `string` & `object` | - |
| `uid?` | `string` | 指定所属对象的普通附件在支持批次绑定的版本上自动使用独立批次。预上传图片时，上传与保存同一对象须使用相同的 uid 和 Token。 |
