# 任务工时 (effort)

查看和维护任务的工时记录。登记、编辑和删除会由禅道重算任务消耗、剩余工时及状态。

## 动作概览

| SDK 动作 | 说明 | 方法 | 路径 |
| --- | --- | --- | --- |
| `list` | 获取任务的工时列表 | `GET` | `/tasks/{taskID}/recordWorkhour` |
| `get` | 获取工时详情 | `GET` | `/tasks/{effortID}/editEffort` |
| `create` | 登记任务工时 | `POST` | `/tasks/{taskID}/recordWorkhour` |
| `batchCreate` | 批量登记同一任务的工时 | `POST` | `/tasks/{taskID}/recordWorkhour` |
| `update` | 编辑工时 | `PUT` | `/tasks/{effortID}/editEffort` |
| `delete` | 删除工时 | `DELETE` | `/tasks/{effortID}/deleteWorkhour` |

## 获取任务的工时列表

返回任务的全部有效记录，不分页。account、date、consumed、left、work 分别为账号、工作日期、本次消耗、预计剩余和工作内容。

- SDK 调用：`request("effort/list", params)`
- HTTP：`GET /tasks/{taskID}/recordWorkhour`
- 动作类型：`list`
- 最低禅道版本：`22.0` / `biz12.7.1` / `max8.0` / `ipd5.0`

### 路径参数

| 参数 | 说明 |
| --- | --- |
| `taskID` | 任务 ID |

### 查询参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| `orderBy` | string | 否 |  | 排序方式，默认 id_desc<br>`id_desc` ID 降序<br>`id_asc` ID 升序<br>`date_desc` 日期降序<br>`date_asc` 日期升序 |

### 请求体

无请求体。

### 返回值

- 返回形态：`list`
- 对象类型：`effort`
- 结果字段：`custom`

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("effort/list", {
  "taskID": 1,
  "orderBy": "id_desc"
});
```
## 获取工时详情

- SDK 调用：`request("effort/get", params)`
- HTTP：`GET /tasks/{effortID}/editEffort`
- 动作类型：`get`
- 最低禅道版本：`22.0` / `biz12.7.1` / `max8.0` / `ipd5.0`

### 路径参数

| 参数 | 说明 |
| --- | --- |
| `effortID` | 工时记录 ID |

### 查询参数

无查询参数。

### 请求体

无请求体。

### 返回值

- 返回形态：`object`
- 对象类型：`effort`
- 结果字段：`effort`

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("effort/get", {
  "effortID": 1
});
```
## 登记任务工时

提交单条工时，保存后通过 effort/list 查询记录 ID。

- SDK 调用：`request("effort/create", params)`
- HTTP：`POST /tasks/{taskID}/recordWorkhour`
- 动作类型：`create`
- 最低禅道版本：`22.0` / `biz12.7.1` / `max8.0` / `ipd5.0`

### 路径参数

| 参数 | 说明 |
| --- | --- |
| `taskID` | 任务 ID |

### 查询参数

无查询参数。

### 请求体

请求体必填：是

Schema:

```json
{
  "type": "object",
  "properties": {
    "date": {
      "type": "string",
      "format": "date",
      "description": "工作日期，YYYY-MM-DD，不能晚于今天"
    },
    "work": {
      "type": "string",
      "description": "工作内容，商业版本必填"
    },
    "consumed": {
      "type": "number",
      "description": "本次消耗工时，须大于 0"
    },
    "left": {
      "type": "number",
      "minimum": 0,
      "description": "预计剩余工时，填 0 可能使任务完成"
    }
  },
  "required": [
    "date",
    "consumed",
    "left"
  ]
}
```

示例:

```json
{
  "date": "<string>",
  "work": "<string>",
  "consumed": 1,
  "left": 1
}
```

### 返回值

- 返回形态：`text`
- 对象类型：无统一对象类型
- 结果字段：`message`

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("effort/create", {
  "taskID": 1,
  "date": "<string>",
  "work": "<string>",
  "consumed": 1,
  "left": 1
});
```
## 批量登记同一任务的工时

- SDK 调用：`request("effort/batchCreate", params)`
- HTTP：`POST /tasks/{taskID}/recordWorkhour`
- 动作类型：`action`
- 最低禅道版本：`22.0` / `biz12.7.1` / `max8.0` / `ipd5.0`

### 路径参数

| 参数 | 说明 |
| --- | --- |
| `taskID` | 任务 ID |

### 查询参数

无查询参数。

### 请求体

请求体必填：是

Schema:

```json
{
  "type": "object",
  "required": [
    "efforts"
  ],
  "properties": {
    "efforts": {
      "type": "array",
      "minItems": 1,
      "items": {
        "type": "object",
        "properties": {
          "date": {
            "type": "string",
            "format": "date",
            "description": "工作日期，YYYY-MM-DD，不能晚于今天"
          },
          "work": {
            "type": "string",
            "description": "工作内容，商业版本必填"
          },
          "consumed": {
            "type": "number",
            "description": "本次消耗工时，须大于 0"
          },
          "left": {
            "type": "number",
            "minimum": 0,
            "description": "预计剩余工时，填 0 可能使任务完成"
          }
        },
        "required": [
          "date",
          "consumed",
          "left"
        ]
      },
      "description": "按登记顺序传入工时对象数组，每项包含 date、work、consumed 和 left。"
    }
  }
}
```

示例:

```json
{
  "efforts": [
    {
      "date": "<string>",
      "work": "<string>",
      "consumed": 1,
      "left": 1
    }
  ]
}
```

### 返回值

- 返回形态：`text`
- 对象类型：无统一对象类型
- 结果字段：`message`

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("effort/batchCreate", {
  "taskID": 1,
  "efforts": [
    {
      "date": "<string>",
      "work": "<string>",
      "consumed": 1,
      "left": 1
    }
  ]
});
```
## 编辑工时

仅修改部分字段时请启用 autoFill。历史记录的剩余工时与任务当前剩余工时可能不同。

- SDK 调用：`request("effort/update", params)`
- HTTP：`PUT /tasks/{effortID}/editEffort`
- 动作类型：`update`
- 最低禅道版本：`22.0` / `biz12.7.1` / `max8.0` / `ipd5.0`

### 路径参数

| 参数 | 说明 |
| --- | --- |
| `effortID` | 工时记录 ID |

### 查询参数

无查询参数。

### 请求体

请求体必填：是

Schema:

```json
{
  "type": "object",
  "properties": {
    "date": {
      "type": "string",
      "format": "date",
      "description": "工作日期，YYYY-MM-DD，不能晚于今天"
    },
    "work": {
      "type": "string",
      "description": "工作内容，商业版本必填"
    },
    "consumed": {
      "type": "number",
      "description": "本次消耗工时，须大于 0"
    },
    "left": {
      "type": "number",
      "minimum": 0,
      "description": "预计剩余工时，填 0 可能使任务完成"
    }
  },
  "required": [
    "date",
    "consumed",
    "left",
    "work"
  ]
}
```

示例:

```json
{
  "date": "<string>",
  "work": "<string>",
  "consumed": 1,
  "left": 1
}
```

### 返回值

- 返回形态：`text`
- 对象类型：无统一对象类型
- 结果字段：`message`

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("effort/update", {
  "effortID": 1,
  "date": "<string>",
  "work": "<string>",
  "consumed": 1,
  "left": 1
});
```
## 删除工时

删除最后一条工时可能使任务恢复为未开始。Biz 12.7.1 使用日志删除权限，删除后任务可能仍为进行中。

- SDK 调用：`request("effort/delete", params)`
- HTTP：`DELETE /tasks/{effortID}/deleteWorkhour`
- 动作类型：`delete`
- 最低禅道版本：`22.0` / `biz12.7.1` / `max8.0` / `ipd5.0`

### 路径参数

| 参数 | 说明 |
| --- | --- |
| `effortID` | 工时记录 ID |

### 查询参数

无查询参数。

### 请求体

无请求体。

### 返回值

- 返回形态：`text`
- 对象类型：无统一对象类型
- 结果字段：`message`

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("effort/delete", {
  "effortID": 1
});
```
