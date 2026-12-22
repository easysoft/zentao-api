# 用例库 (caselib)

管理独立于产品的用例库。库内用例可用 testcase/update 编辑、testcase/delete 删除。

## 动作概览

| SDK 动作 | 说明 | 方法 | 路径 |
| --- | --- | --- | --- |
| `list` | 获取可访问的用例库 | `GET` | `/caselibs/ajaxGetDropMenu` |
| `get` | 获取用例库详情 | `GET` | `/caselibs/{libID}` |
| `create` | 创建用例库 | `POST` | `/caselibs` |
| `update` | 编辑用例库 | `PUT` | `/caselibs/{libID}` |
| `delete` | 删除用例库 | `DELETE` | `/caselibs/{libID}` |
| `browse` | 浏览库内用例 | `GET` | `/caselibs/browse` |
| `modules` | 获取库内模块选项 | `GET` | `/caselibs/createCase` |
| `viewCase` | 获取库内用例详情 | `GET` | `/caselibs/viewCase` |
| `createCase` | 创建库内用例 | `POST` | `/caselibs/createCase` |
| `batchCreateCase` | 批量创建库内用例 | `POST` | `/caselibs/batchCreateCase` |
| `import` | 导入结构化用例 | `POST` | `/caselibs/showImport` |

## 获取可访问的用例库

返回当前账号可见的全部用例库 ID 和名称，不分页。

- SDK 调用：`request("caselib/list", params)`
- HTTP：`GET /caselibs/ajaxGetDropMenu`
- 动作类型：`list`
- 最低禅道版本：`22.0` / `biz12.7.1` / `max8.0` / `ipd5.0`

### 路径参数

无路径参数。

### 查询参数

无查询参数。

### 请求体

无请求体。

### 返回值

- 返回形态：`list`
- 对象类型：`caselib`
- 结果字段：`custom`

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("caselib/list");
```
## 获取用例库详情

- SDK 调用：`request("caselib/get", params)`
- HTTP：`GET /caselibs/{libID}`
- 动作类型：`get`
- 最低禅道版本：`22.0` / `biz12.7.1` / `max8.0` / `ipd5.0`

### 路径参数

| 参数 | 说明 |
| --- | --- |
| `libID` | 用例库 ID |

### 查询参数

无查询参数。

### 请求体

无请求体。

### 返回值

- 返回形态：`object`
- 对象类型：`caselib`
- 结果字段：`lib`

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("caselib/get", {
  "libID": 1
});
```
## 创建用例库

服务端返回空响应时，通过创建前后的可见库列表核对新增 ID。若无法确认，请先查询列表再决定是否重试。

- SDK 调用：`request("caselib/create", params)`
- HTTP：`POST /caselibs`
- 动作类型：`create`
- 最低禅道版本：`22.0` / `biz12.7.1` / `max8.0` / `ipd5.0`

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
  "required": [
    "name"
  ],
  "properties": {
    "name": {
      "type": "string",
      "description": "用例库名称"
    },
    "desc": {
      "type": "string",
      "description": "用例库描述 (HTML)"
    },
    "acl": {
      "type": "string",
      "description": "访问控制，open 公开，private 私有。私有库需 23.1、Biz 14.1、Max 9.1 或 IPD 6.1 起。"
    },
    "whitelist": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "description": "私有库白名单账号"
    }
  }
}
```

示例:

```json
{
  "name": "<string>",
  "desc": "<string>",
  "acl": "<string>",
  "whitelist": [
    "<string>"
  ]
}
```

### 返回值

- 返回形态：`object`
- 对象类型：`caselib`

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("caselib/create", {
  "name": "<string>",
  "desc": "<string>",
  "acl": "<string>",
  "whitelist": [
    "<string>"
  ]
});
```
## 编辑用例库

仅修改部分字段时请启用 autoFill，保留原描述、访问控制和白名单。支持私有库的版本需提供 acl 或启用 autoFill。

- SDK 调用：`request("caselib/update", params)`
- HTTP：`PUT /caselibs/{libID}`
- 动作类型：`update`
- 最低禅道版本：`22.0` / `biz12.7.1` / `max8.0` / `ipd5.0`

### 路径参数

| 参数 | 说明 |
| --- | --- |
| `libID` | 用例库 ID |

### 查询参数

无查询参数。

### 请求体

请求体必填：是

Schema:

```json
{
  "type": "object",
  "required": [
    "name"
  ],
  "properties": {
    "name": {
      "type": "string",
      "description": "用例库名称"
    },
    "desc": {
      "type": "string",
      "description": "用例库描述 (HTML)"
    },
    "acl": {
      "type": "string",
      "description": "访问控制，open 公开，private 私有。私有库需 23.1、Biz 14.1、Max 9.1 或 IPD 6.1 起。"
    },
    "whitelist": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "description": "私有库白名单账号"
    }
  }
}
```

示例:

```json
{
  "name": "<string>",
  "desc": "<string>",
  "acl": "<string>",
  "whitelist": [
    "<string>"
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

const result = await request("caselib/update", {
  "libID": 1,
  "name": "<string>",
  "desc": "<string>",
  "acl": "<string>",
  "whitelist": [
    "<string>"
  ]
});
```
## 删除用例库

- SDK 调用：`request("caselib/delete", params)`
- HTTP：`DELETE /caselibs/{libID}`
- 动作类型：`delete`
- 最低禅道版本：`22.0` / `biz12.7.1` / `max8.0` / `ipd5.0`

### 路径参数

| 参数 | 说明 |
| --- | --- |
| `libID` | 用例库 ID |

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

const result = await request("caselib/delete", {
  "libID": 1
});
```
## 浏览库内用例

- SDK 调用：`request("caselib/browse", params)`
- HTTP：`GET /caselibs/browse`
- 动作类型：`list`
- 最低禅道版本：`22.0` / `biz12.7.1` / `max8.0` / `ipd5.0`

### 路径参数

无路径参数。

### 查询参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| `libID` | number | 是 |  | 用例库 ID |
| `browseType` | string | 否 |  | 浏览类型，如 all、byModule 或 bySearch |
| `param` | number | 否 |  | 模块 ID 或搜索条件 ID |
| `orderBy` | string | 否 |  | 排序方式，如 id_desc |
| `pageID` | number | 否 |  | 页码 |
| `recPerPage` | number | 否 |  | 每页条数 |

### 请求体

无请求体。

### 返回值

- 返回形态：`list`
- 对象类型：`testcase`
- 结果字段：`custom`
- 分页字段：`pager`

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("caselib/browse", {
  "libID": 1,
  "browseType": "<string>",
  "param": 1,
  "orderBy": "<string>",
  "pageID": 1,
  "recPerPage": 1
});
```
## 获取库内模块选项

返回可选模块的 ID 和路径，根模块 ID 为 0。需库内建用例权限。

- SDK 调用：`request("caselib/modules", params)`
- HTTP：`GET /caselibs/createCase`
- 动作类型：`list`
- 最低禅道版本：`22.0` / `biz12.7.1` / `max8.0` / `ipd5.0`

### 路径参数

无路径参数。

### 查询参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| `libID` | number | 是 |  | 用例库 ID |

### 请求体

无请求体。

### 返回值

- 返回形态：`list`
- 对象类型：`module`
- 结果字段：`custom`

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("caselib/modules", {
  "libID": 1
});
```
## 获取库内用例详情

- SDK 调用：`request("caselib/viewCase", params)`
- HTTP：`GET /caselibs/viewCase`
- 动作类型：`get`
- 最低禅道版本：`22.0` / `biz12.7.1` / `max8.0` / `ipd5.0`

### 路径参数

无路径参数。

### 查询参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| `caseID` | number | 是 |  | 用例 ID |
| `version` | number | 否 |  | 用例版本，默认最新 |

### 请求体

无请求体。

### 返回值

- 返回形态：`object`
- 对象类型：`testcase`
- 结果字段：`testcase`

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("caselib/viewCase", {
  "caseID": 1,
  "version": 1
});
```
## 创建库内用例

保存后可通过 browse 查询用例 ID。

- SDK 调用：`request("caselib/createCase", params)`
- HTTP：`POST /caselibs/createCase`
- 动作类型：`action`
- 最低禅道版本：`22.0` / `biz12.7.1` / `max8.0` / `ipd5.0`

### 路径参数

无路径参数。

### 查询参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| `libID` | number | 是 |  | 用例库 ID |

### 请求体

请求体必填：是

Schema:

```json
{
  "type": "object",
  "required": [
    "title",
    "type"
  ],
  "properties": {
    "title": {
      "type": "string",
      "description": "用例标题"
    },
    "type": {
      "type": "string",
      "description": "用例类型，如 feature"
    },
    "module": {
      "type": "integer",
      "description": "库内模块 ID，根模块为 0"
    },
    "pri": {
      "type": "integer",
      "description": "优先级"
    },
    "precondition": {
      "type": "string",
      "description": "前置条件"
    },
    "keywords": {
      "type": "string",
      "description": "关键词"
    },
    "stage": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "description": "适用阶段"
    },
    "steps": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "description": "步骤描述数组"
    },
    "expects": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "description": "与步骤一一对应的预期结果数组"
    },
    "stepType": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "description": "步骤类型数组，默认均为 step。group 表示分组，紧随其后的 item 为子步骤，分组的预期结果请填空字符串。"
    },
    "reviewer": {
      "type": "string",
      "description": "评审人账号"
    }
  }
}
```

示例:

```json
{
  "title": "<string>",
  "type": "<string>",
  "module": 1,
  "pri": 1,
  "precondition": "<string>",
  "keywords": "<string>",
  "stage": [
    "<string>"
  ],
  "steps": [
    "<string>"
  ],
  "expects": [
    "<string>"
  ],
  "stepType": [
    "<string>"
  ],
  "reviewer": "<string>"
}
```

### 返回值

- 返回形态：`text`
- 对象类型：无统一对象类型
- 结果字段：`message`

### SDK 示例

```ts
import { request } from 'zentao-api';

const result = await request("caselib/createCase", {
  "libID": 1,
  "title": "<string>",
  "type": "<string>",
  "module": 1,
  "pri": 1,
  "precondition": "<string>",
  "keywords": "<string>",
  "stage": [
    "<string>"
  ],
  "steps": [
    "<string>"
  ],
  "expects": [
    "<string>"
  ],
  "stepType": [
    "<string>"
  ],
  "reviewer": "<string>"
});
```
## 批量创建库内用例

- SDK 调用：`request("caselib/batchCreateCase", params)`
- HTTP：`POST /caselibs/batchCreateCase`
- 动作类型：`action`
- 最低禅道版本：`22.0` / `biz12.7.1` / `max8.0` / `ipd5.0`

### 路径参数

无路径参数。

### 查询参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| `libID` | number | 是 |  | 用例库 ID |

### 请求体

请求体必填：是

Schema:

```json
{
  "type": "object",
  "required": [
    "cases"
  ],
  "properties": {
    "cases": {
      "type": "array",
      "minItems": 1,
      "items": {
        "type": "object",
        "required": [
          "title",
          "type"
        ],
        "properties": {
          "title": {
            "type": "string",
            "description": "用例标题"
          },
          "type": {
            "type": "string",
            "description": "用例类型，如 feature"
          },
          "module": {
            "type": "integer",
            "description": "库内模块 ID，根模块为 0"
          },
          "pri": {
            "type": "integer",
            "description": "优先级"
          },
          "precondition": {
            "type": "string",
            "description": "前置条件"
          },
          "keywords": {
            "type": "string",
            "description": "关键词"
          },
          "stage": {
            "type": "array",
            "items": {
              "type": "string"
            },
            "description": "适用阶段"
          }
        }
      },
      "description": "用例对象数组。每项必填 title、type，可选 module、pri、precondition、keywords、stage。带步骤请使用 import。"
    }
  }
}
```

示例:

```json
{
  "cases": [
    {
      "title": "<string>",
      "type": "<string>",
      "module": 1,
      "pri": 1,
      "precondition": "<string>",
      "keywords": "<string>",
      "stage": [
        "<string>"
      ]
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

const result = await request("caselib/batchCreateCase", {
  "libID": 1,
  "cases": [
    {
      "title": "<string>",
      "type": "<string>",
      "module": 1,
      "pri": 1,
      "precondition": "<string>",
      "keywords": "<string>",
      "stage": [
        "<string>"
      ]
    }
  ]
});
```
## 导入结构化用例

只新增用例。请先把文件内容转换为 cases 数组。开源版逐条创建，失败时停止，请先通过 browse 核对已保存的用例。

- SDK 调用：`request("caselib/import", params)`
- HTTP：`POST /caselibs/showImport`
- 动作类型：`action`
- 最低禅道版本：`22.0` / `biz12.7.1` / `max8.0` / `ipd5.0`

### 路径参数

无路径参数。

### 查询参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| `libID` | number | 是 |  | 用例库 ID |

### 请求体

请求体必填：是

Schema:

```json
{
  "type": "object",
  "required": [
    "cases"
  ],
  "properties": {
    "cases": {
      "type": "array",
      "minItems": 1,
      "items": {
        "type": "object",
        "required": [
          "title",
          "type"
        ],
        "properties": {
          "title": {
            "type": "string",
            "description": "用例标题"
          },
          "type": {
            "type": "string",
            "description": "用例类型，如 feature"
          },
          "module": {
            "type": "integer",
            "description": "库内模块 ID，根模块为 0"
          },
          "pri": {
            "type": "integer",
            "description": "优先级"
          },
          "precondition": {
            "type": "string",
            "description": "前置条件"
          },
          "keywords": {
            "type": "string",
            "description": "关键词"
          },
          "stage": {
            "type": "array",
            "items": {
              "type": "string"
            },
            "description": "适用阶段"
          },
          "steps": {
            "type": "array",
            "items": {
              "type": "string"
            },
            "description": "步骤描述数组"
          },
          "expects": {
            "type": "array",
            "items": {
              "type": "string"
            },
            "description": "与步骤一一对应的预期结果数组"
          },
          "stepType": {
            "type": "array",
            "items": {
              "type": "string"
            },
            "description": "步骤类型数组，默认均为 step。group 表示分组，紧随其后的 item 为子步骤，分组的预期结果请填空字符串。"
          }
        }
      },
      "description": "用例对象数组。每项必填 title、type，可选 module、pri、precondition、keywords、stage、steps、expects、stepType。步骤和预期分别传字符串数组。"
    }
  }
}
```

示例:

```json
{
  "cases": [
    {
      "title": "<string>",
      "type": "<string>",
      "module": 1,
      "pri": 1,
      "precondition": "<string>",
      "keywords": "<string>",
      "stage": [
        "<string>"
      ],
      "steps": [
        "<string>"
      ],
      "expects": [
        "<string>"
      ],
      "stepType": [
        "<string>"
      ]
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

const result = await request("caselib/import", {
  "libID": 1,
  "cases": [
    {
      "title": "<string>",
      "type": "<string>",
      "module": 1,
      "pri": 1,
      "precondition": "<string>",
      "keywords": "<string>",
      "stage": [
        "<string>"
      ],
      "steps": [
        "<string>"
      ],
      "expects": [
        "<string>"
      ],
      "stepType": [
        "<string>"
      ]
    }
  ]
});
```
