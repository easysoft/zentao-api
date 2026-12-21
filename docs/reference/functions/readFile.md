[zentao-api](../index.md) / readFile

# Function: readFile()

## Call Signature

> **readFile**(`source`, `options?`): `Promise`\<[`FileContent`](../interfaces/FileContent.md)\<`"arrayBuffer"`\>\>

读取当前站点的附件或协同文档图片。先校验 file/read 的版本要求，再解析归属并按数字 ID 读取内容。

### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `source` | [`FileReferenceSource`](../type-aliases/FileReferenceSource.md) | 文件 ID、禅道链接或解析后的引用。 |
| `options?` | [`ReadFileOptions`](../interfaces/ReadFileOptions.md) & `object` | 指定返回格式、客户端、已有文档或取消信号等。 |

### Returns

`Promise`\<[`FileContent`](../interfaces/FileContent.md)\<`"arrayBuffer"`\>\>

文件元数据和内容。选择 response 时，data 为原始 Response，超时和取消信号持续控制响应体。

### Throws

引用无效、归属不符、版本不支持、请求失败或取消时抛出相应错误。

## Call Signature

> **readFile**\<`T`\>(`source`, `options`): `Promise`\<[`FileContent`](../interfaces/FileContent.md)\<`T`\>\>

读取当前站点的附件或协同文档图片。先校验 file/read 的版本要求，再解析归属并按数字 ID 读取内容。

### Type Parameters

| Type Parameter |
| ------ |
| <a id="type-parameter-t"></a> `T` *extends* [`FileResponseType`](../type-aliases/FileResponseType.md) |

### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `source` | [`FileReferenceSource`](../type-aliases/FileReferenceSource.md) | 文件 ID、禅道链接或解析后的引用。 |
| `options` | [`ReadFileOptions`](../interfaces/ReadFileOptions.md) & `object` | 指定返回格式、客户端、已有文档或取消信号等。 |

### Returns

`Promise`\<[`FileContent`](../interfaces/FileContent.md)\<`T`\>\>

文件元数据和内容。选择 response 时，data 为原始 Response，超时和取消信号持续控制响应体。

### Throws

引用无效、归属不符、版本不支持、请求失败或取消时抛出相应错误。

## Call Signature

> **readFile**(`source`, `options?`): `Promise`\<[`FileContent`](../interfaces/FileContent.md)\<[`FileResponseType`](../type-aliases/FileResponseType.md)\>\>

读取当前站点的附件或协同文档图片。先校验 file/read 的版本要求，再解析归属并按数字 ID 读取内容。

### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `source` | [`FileReferenceSource`](../type-aliases/FileReferenceSource.md) | 文件 ID、禅道链接或解析后的引用。 |
| `options?` | [`ReadFileOptions`](../interfaces/ReadFileOptions.md) | 指定返回格式、客户端、已有文档或取消信号等。 |

### Returns

`Promise`\<[`FileContent`](../interfaces/FileContent.md)\<[`FileResponseType`](../type-aliases/FileResponseType.md)\>\>

文件元数据和内容。选择 response 时，data 为原始 Response，超时和取消信号持续控制响应体。

### Throws

引用无效、归属不符、版本不支持、请求失败或取消时抛出相应错误。
