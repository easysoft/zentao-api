[zentao-api](../index.md) / ModuleActionRequestCallback

# Type Alias: ModuleActionRequestCallback

> **ModuleActionRequestCallback** = (`info`) => `Promise`\<`unknown`\>

自定义动作的请求发送逻辑，在版本检查、参数解析和请求体准备完成后调用。
返回原始响应数据，后续按动作定义提取结果、分页并应用请求选项。
默认原样传递回调抛出的异常。需要附加附件批次或警告时，SDK 为当前请求创建异常，并通过 `cause` 保留原异常。

## Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `info` | \{ `actionAssistant?`: [`ActionAssistant`](ActionAssistant.md); `body`: `unknown`; `bodyType?`: [`ClientRequestBodyType`](ClientRequestBodyType.md); `client`: [`ZentaoClient`](../classes/ZentaoClient.md); `insecure?`: `boolean`; `options`: [`RequestOptions`](../interfaces/RequestOptions.md); `request`: [`ModuleActionRequest`](../interfaces/ModuleActionRequest.md); `responseType?`: [`ClientResponseType`](ClientResponseType.md); `signal?`: `AbortSignal`; `timeout?`: `number`; `version?`: `string` \| `null`; \} | - |
| `info.actionAssistant?` | [`ActionAssistant`](ActionAssistant.md) | 操作辅助工具标记，未指定时回落到全局选项；需传给客户端及回调内部的后续请求。 |
| `info.body` | `unknown` | 准备好的请求体，例如 JSON 对象或上传用的 FormData。 |
| `info.bodyType?` | [`ClientRequestBodyType`](ClientRequestBodyType.md) | 请求体序列化方式，可直接传给客户端。 |
| `info.client` | [`ZentaoClient`](../classes/ZentaoClient.md) | 本次调用选定的客户端。 |
| `info.insecure?` | `boolean` | 本次请求的 TLS 选项，未指定时回落到全局选项。 |
| `info.options` | [`RequestOptions`](../interfaces/RequestOptions.md) | 调用方传入的原始请求选项。 |
| `info.request` | [`ModuleActionRequest`](../interfaces/ModuleActionRequest.md) | 解析后的路径、查询参数、请求体数据及动作定义。 |
| `info.responseType?` | [`ClientResponseType`](ClientResponseType.md) | readFile 为 file/read 指定的客户端响应格式。 |
| `info.signal?` | `AbortSignal` | 复合文件读取期间的取消信号，传给客户端可及时终止当前请求。 |
| `info.timeout?` | `number` | 本次请求的超时选项，未指定时回落到全局选项。 |
| `info.version?` | `string` \| `null` | 本次请求用于版本检查的禅道版本。跳过检查时为 null。 |

## Returns

`Promise`\<`unknown`\>
