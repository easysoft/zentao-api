# 测试单 (testtask)

测试单管理，支持获取测试单列表，支持获取产品/项目/执行下的测试单、创建测试单、获取测试单详情、修改测试单、删除测试单

## 动作概览

| SDK 动作 | 说明 | 方法 | 路径 |
| --- | --- | --- | --- |
| `list` | 获取测试单列表，支持获取产品/项目/执行下的测试单 | `GET` | `/{scope}/{scopeID}/testtasks` |
| `create` | 创建测试单 | `POST` | `/testtasks` |
| `get` | 获取测试单详情 | `GET` | `/testtasks/{testtaskID}` |
| `update` | 修改测试单 | `PUT` | `/testtasks/{testtaskID}` |
| `delete` | 删除测试单 | `DELETE` | `/testtasks/{testtaskID}` |
| `linkCase` | 测试单关联用例 | `POST` | `/testtasks/{testtaskID}/linkCase` |
| `batchAssign` | 指派测试单用例执行人 | `POST` | `/testtasks/{testtaskID}/batchAssign` |

## 获取测试单列表，支持获取产品/项目/执行下的测试单

- SDK 调用：`request("testtask/list", params)`
- HTTP：`GET /{scope}/{scopeID}/testtasks`
- 动作类型：`list`
- 最低禅道版本：`22.0` / `biz13.0` / `max8.0` / `ipd5.0`

### 路径参数

| 参数 | 说明 |
| --- | --- |
| `scope` | 测试单所属范围 |
| `scopeID` | 所属范围ID |

### 查询参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| `browseType` | string | 否 | `all` | 状态，默认是all<br>`all` 全部<br>`wait` 未开始<br>`doing` 进行中<br>`done` 已完成<br>`blocked` 阻塞 |
| `orderBy` | string | 否 |  | 排序<br>`id_asc` ID 升序<br>`id_desc` ID 降序<br>`name_asc` 名称 升序<br>`name_desc` 名称 降序<br>`status_asc` 状态 升序<br>`status_desc` 状态 降序 |
| `recPerPage` | number | 否 |  | 每页数量，不超过1000 |
| `pageID` | number | 否 |  | 页码，从第1页开始 |

### 请求体

无请求体。

### 返回值

- 返回形态：`list`
- 对象类型：`testtask`
- 结果字段：`testtasks`
- 分页字段：`pager`

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("testtask/list", {
  "scope": "<string>",
  "scopeID": 1,
  "browseType": "all",
  "orderBy": "id_asc",
  "recPerPage": 1,
  "pageID": 1
});
```
## 创建测试单

- SDK 调用：`request("testtask/create", params)`
- HTTP：`POST /testtasks`
- 动作类型：`create`
- 最低禅道版本：`22.0` / `biz13.0` / `max8.0` / `ipd5.0`

### 路径参数

无路径参数。

### 查询参数

无查询参数。

### 请求体

请求体必填：是

Schema:

```json
{
  "type": "object",
  "properties": {
    "productID": {
      "type": "integer",
      "description": "所属产品ID",
      "format": "int32"
    },
    "name": {
      "type": "string",
      "description": "测试单名称"
    },
    "build": {
      "type": "integer",
      "description": "提测构建/版本",
      "format": "int32"
    },
    "execution": {
      "type": "integer",
      "description": "所属执行",
      "format": "int32"
    },
    "type": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "description": "类型(integrate 集成测试 | system 系统测试 | acceptance 验收测试 | performance 性能测试 | safety 安全测试)"
    },
    "owner": {
      "type": "string",
      "description": "负责人"
    },
    "status": {
      "type": "string",
      "description": "状态(wait 未开始 | doing 进行中 | done 已关闭 | blocked 被阻塞)"
    },
    "begin": {
      "type": "string",
      "description": "开始日期"
    },
    "end": {
      "type": "string",
      "description": "结束日期"
    },
    "desc": {
      "type": "string",
      "description": "描述 (HTML)"
    }
  },
  "required": [
    "productID",
    "name",
    "build",
    "begin",
    "end"
  ]
}
```

示例:

```json
{
  "productID": 1,
  "name": "智能家居V1.0测试单",
  "build": 1,
  "execution": 3,
  "type": [
    "integrate"
  ],
  "owner": "admin",
  "status": "wait",
  "begin": "2026-01-01",
  "end": "2026-02-01",
  "desc": "test"
}
```

### 返回值

- 返回形态：`object`
- 对象类型：`testtask`

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("testtask/create", {
  "productID": 1,
  "name": "<string>",
  "build": 1,
  "execution": 1,
  "type": [
    "<string>"
  ],
  "owner": "<string>",
  "status": "<string>",
  "begin": "<string>",
  "end": "<string>",
  "desc": "<string>"
});
```
## 获取测试单详情

- SDK 调用：`request("testtask/get", params)`
- HTTP：`GET /testtasks/{testtaskID}`
- 动作类型：`get`
- 最低禅道版本：`22.0` / `biz13.0` / `max8.0` / `ipd5.0`

### 路径参数

| 参数 | 说明 |
| --- | --- |
| `testtaskID` | 测试单ID |

### 查询参数

无查询参数。

### 请求体

无请求体。

### 返回值

- 返回形态：`object`
- 对象类型：`testtask`
- 结果字段：`testtask`

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("testtask/get", {
  "testtaskID": 1
});
```
## 修改测试单

- SDK 调用：`request("testtask/update", params)`
- HTTP：`PUT /testtasks/{testtaskID}`
- 动作类型：`update`
- 最低禅道版本：`22.0` / `biz13.0` / `max8.0` / `ipd5.0`

### 路径参数

| 参数 | 说明 |
| --- | --- |
| `testtaskID` | 测试单ID |

### 查询参数

无查询参数。

### 请求体

请求体必填：是

Schema:

```json
{
  "type": "object",
  "properties": {
    "name": {
      "type": "string",
      "description": "测试单名称"
    },
    "build": {
      "type": "integer",
      "description": "提测构建/版本",
      "format": "int32"
    },
    "execution": {
      "type": "integer",
      "description": "所属执行",
      "format": "int32"
    },
    "type": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "description": "类型(integrate 集成测试 | system 系统测试 | acceptance 验收测试 | performance 性能测试 | safety 安全测试)"
    },
    "owner": {
      "type": "string",
      "description": "负责人"
    },
    "status": {
      "type": "string",
      "description": "状态(wait 未开始 | doing 进行中 | done 已关闭 | blocked 被阻塞)"
    },
    "begin": {
      "type": "string",
      "description": "开始日期"
    },
    "end": {
      "type": "string",
      "description": "结束日期"
    },
    "desc": {
      "type": "string",
      "description": "描述 (HTML)"
    },
    "pri": {
      "type": "integer",
      "description": "优先级",
      "format": "int32"
    },
    "mailto": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "description": "抄送给"
    }
  },
  "required": [
    "name",
    "build",
    "begin",
    "end"
  ]
}
```

示例:

```json
{
  "name": "智能家居V1.0测试单",
  "build": 1,
  "execution": 3,
  "type": [
    "integrate"
  ],
  "owner": "admin",
  "status": "wait",
  "begin": "2026-01-01",
  "end": "2026-02-01",
  "desc": "test"
}
```

### 返回值

- 返回形态：`object`
- 对象类型：无统一对象类型

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("testtask/update", {
  "testtaskID": 1,
  "name": "<string>",
  "build": 1,
  "execution": 1,
  "type": [
    "<string>"
  ],
  "owner": "<string>",
  "status": "<string>",
  "begin": "<string>",
  "end": "<string>",
  "desc": "<string>",
  "pri": 1,
  "mailto": [
    "<string>"
  ]
});
```
## 删除测试单

- SDK 调用：`request("testtask/delete", params)`
- HTTP：`DELETE /testtasks/{testtaskID}`
- 动作类型：`delete`
- 最低禅道版本：`22.0` / `biz13.0` / `max8.0` / `ipd5.0`

### 路径参数

| 参数 | 说明 |
| --- | --- |
| `testtaskID` | 测试单ID |

### 查询参数

无查询参数。

### 请求体

无请求体。

### 返回值

- 返回形态：`text`
- 对象类型：无统一对象类型

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("testtask/delete", {
  "testtaskID": 1
});
```
## 测试单关联用例

按顺序配对用例 ID 和版本号。仅提交尚未关联的用例，重复关联会重建执行记录并重置指派人。

- SDK 调用：`request("testtask/linkCase", params)`
- HTTP：`POST /testtasks/{testtaskID}/linkCase`
- 动作类型：`action`
- 最低禅道版本：`22.2` / `biz13.2` / `max8.2` / `ipd5.2`

### 路径参数

| 参数 | 说明 |
| --- | --- |
| `testtaskID` | 测试单 ID |

### 查询参数

无查询参数。

### 请求体

请求体必填：是
请求媒体类型：`application/json`

Schema:

```json
{
  "type": "object",
  "required": [
    "case",
    "version"
  ],
  "example": {
    "case": [
      42,
      53
    ],
    "version": [
      2,
      1
    ]
  },
  "properties": {
    "case": {
      "type": "array",
      "minItems": 1,
      "items": {
        "type": "integer",
        "minimum": 1
      },
      "description": "待关联的用例 ID 数组"
    },
    "version": {
      "type": "array",
      "minItems": 1,
      "items": {
        "type": "integer",
        "minimum": 1
      },
      "description": "对应的用例版本号，长度和顺序须与 case 一致"
    }
  }
}
```

示例:

```json
{
  "case": [
    42,
    53
  ],
  "version": [
    2,
    1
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

const result = await request("testtask/linkCase", {
  "testtaskID": 1,
  "case": [
    42,
    53
  ],
  "version": [
    2,
    1
  ]
});
```
## 指派测试单用例执行人

把本测试单中已关联的用例指派给指定账号，同一用例可以在不同测试单中分别指派。

- SDK 调用：`request("testtask/batchAssign", params)`
- HTTP：`POST /testtasks/{testtaskID}/batchAssign`
- 动作类型：`action`
- 最低禅道版本：`22.2` / `biz13.2` / `max8.2` / `ipd5.2`

### 路径参数

| 参数 | 说明 |
| --- | --- |
| `testtaskID` | 测试单 ID |

### 查询参数

无查询参数。

### 请求体

请求体必填：是
请求媒体类型：`application/json`

Schema:

```json
{
  "type": "object",
  "required": [
    "caseIdList",
    "assignedTo"
  ],
  "example": {
    "caseIdList": [
      42
    ],
    "assignedTo": "lisi"
  },
  "properties": {
    "caseIdList": {
      "type": "array",
      "minItems": 1,
      "items": {
        "type": "integer",
        "minimum": 1
      },
      "description": "本测试单已关联的用例 ID 数组"
    },
    "assignedTo": {
      "type": "string",
      "minLength": 1,
      "description": "执行人账号"
    }
  }
}
```

示例:

```json
{
  "caseIdList": [
    42
  ],
  "assignedTo": "lisi"
}
```

### 返回值

- 返回形态：`text`
- 对象类型：无统一对象类型
- 结果字段：`message`

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("testtask/batchAssign", {
  "testtaskID": 1,
  "caseIdList": [
    42
  ],
  "assignedTo": "lisi"
});
```
