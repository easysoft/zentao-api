# 模块注册表与扩展

高阶 `request()` 根据模块注册表找到动作的路径、参数和返回结构。注册表可以在运行时查询，也可以新增模块或修改已有动作。

## 查询模块、动作和参数

```ts
import {
  getModule,
  getModuleAction,
  getModuleActionParams,
  getModuleNames,
  getObjectProps,
} from 'zentao-api';

const modules = getModuleNames();
const action = getModuleAction('bug', 'create');
const params = getModuleActionParams('bug', 'create');
const steps = getObjectProps('bug').steps; // { label: '重现步骤', type: 'text', textType: 'html', visibility: 2 }
```

传入 `version` 可以只查询该禅道版本支持的内容：

```ts
const supported = getModule('story', { version: 'biz13.0' });
const unavailable = getModuleAction('story', 'getGrades', { version: 'biz13.0' }); // undefined
const supportedParams = getModuleActionParams('story', 'create', { version: 'biz13.0', roles: ['body'] });
```

模块查询只使用显式传入的 `version`，省略时返回当前完整定义，不受全局版本影响。过滤后没有动作的模块不返回。旧动作后续新增的参数仍按当前定义返回，不做参数级版本过滤。

## 新增模块

SDK 尚未注册的 API 可以定义为自定义模块：

```ts
import { defineModules, request } from 'zentao-api';

defineModules({
  name: 'custom',
  actions: [
    {
      name: 'list',
      minVersion: ['22.0', 'biz13.0', 'max8.0', 'ipd5.0'],
      type: 'list',
      path: '/custom',
      resultGetter: 'items',
    },
  ],
});

const result = await request('custom/list');
```

扩展代码要在第一次调用相关的 `request()` 之前执行。

`defineModules()` 遇到同名模块时合并定义：同名动作被替换，其他动作保留。传入 `{ replace: true }` 可整体替换同名模块。`defineModuleActions()` 用于向已有模块追加动作，或整体替换其中的同名动作。

## 修改已有动作

只需修改个别字段时，使用 `extendModuleAction()`。补丁对象会深度合并，数组会整体替换：

```ts
import { extendModuleAction } from 'zentao-api';

extendModuleAction('task', 'list', {
  path: '/executions/{executionID}/tasks',
  pathParams: { executionID: '执行 ID' },
});
```

需要在发送前调整请求数据时，为动作设置 `beforeRequest`，见[在请求发送前调整请求数据](./examples.md#在请求发送前调整请求数据)。

## 最低版本

所有完整的动作定义都必须包含非空的 `minVersion` 数组，同一系列不能重复。未列出的系列视为不支持。请按具体操作查询最低版本，同一模块内的动作可能不同。

例如，用例库和任务工时模块支持 `22.0 / biz12.7.1 / max8.0 / ipd5.0` 起的版本。Biz 12.7.1 还支持 `testcase/get`、`testcase/update`、`testcase/delete` 以及 `task/get`、`task/start` 和 `task/finish`。

请求时如何取得和检查禅道版本，见[服务器配置与版本检查](./profiles-and-errors.md#服务器配置与版本检查)。

## 结果对象类型

响应中的 `resultObjectType` 标识结果对象的 SDK 资源类型：

```ts
const result = await request('product/list');
console.log(result.resultObjectType); // 'product'
```

成功返回对象或列表时提供该字段，空列表也保留。失败、无统一类型或动态参数无法解析时省略。返回 `{id}` 的动作可以标注类型，仅返回状态或消息的内置接口不标注。筛选、摘取和转换保留动作声明的类型，不改写业务记录内的 `objectType`。

动作定义中的 `resultObjectType` 支持三种写法，`getModuleAction()` 和 `exportRegistry()` 都会保留它：

| 定义 | 含义 |
| --- | --- |
| `'bug'` | 固定的结果对象类型，不要求存在同名模块 |
| `null` | 无统一对象类型，并阻止默认推导 |
| `{param: 'relatedObjectType', map: {projectdeliverable: 'deliverable'}}` | 从最终调用参数读取类型，按映射转换；未命中时保留原值 |

省略时，注册阶段为 `object` / `list` 动作补齐所属模块名，为其他形态补齐 `null`。动态规则读取 `beforeRequest` 执行后的 `params[param]`，要求是非空字符串。显式类型也适用于返回 `{id}` 的 `text` 动作。

内置类型沿用 SDK 资源名，如 `testcase`、`change` 和 `deliverable`。`my/profile` 返回 `user`，`product/repos` 返回 `repo`。`relation/list` 可能混合多种对象，整体类型为 `null`，可读取各条记录已有的 `objectType`。类型字段不保证 `getObjectProps()` 已收录该类型的字段词典。
