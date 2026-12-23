# 参与贡献

欢迎提交 Issue 和 Pull Request。提交代码前请确保 `bun run check` 通过。

## 开发环境

本仓库使用 [Bun](https://bun.sh) 1.5 开发和验证。请只用 Bun 安装依赖，以免生成额外 lockfile。

```sh
bun install
bun run test              # 单元测试，最多同时运行 4 个测试文件
bun run test:real         # 真实禅道环境集成测试
bun run lint:changed      # 检查本地改动
bun run lint              # 全量检查源码、脚本和测试
bun run typecheck         # 检查 SDK 源码类型
bun run typecheck:tests   # 同时检查测试和脚本的类型
bun run build             # 构建 ESM、类型声明和浏览器全局包
bun run docs:dev          # 生成并预览文档站
bun run check             # 测试、类型检查、增量 lint、注册表、构建、架构和冒烟测试
```

- 单独运行一个测试文件可用 `bun test tests/client.test.ts`。
- 类型检查使用 `bun check --no-script`，避免触发同名的 `check` 脚本。
- `bun run lint:changed` 默认检查相对 `HEAD` 变更的文件，包括暂存、未暂存和新增文件。检查整个分支可用 `LINT_BASE=origin/main bun run lint:changed`。CI 使用 PR 的目标提交或推送前的提交作为基准，无法比较时执行全量检查。
- `bun build --dts --no-bundle` 按源码目录生成 ESM 和类型声明，随后由 `scripts/build-browser.ts` 注入版本信息并生成浏览器全局包。TypeDoc 使用项目安装的 TypeScript 6。

## 更新模块注册表

`src/modules/generated.ts` 由 `data/zentao-openapi.json` 和 `scripts/zentao-api-map.json` 生成，请勿手动编辑。更新规范或映射后运行：

```sh
bun run scripts/update-registry.ts
bun run registry:audit
bun run docs:generate
```

`docs/reference/` 和 `docs/zentao-api/` 也是生成文件。注册表或公开 API 的注释有变化时，请把重新生成的文档放进同一个提交。

结果对象类型与默认推导不一致时，在 `scripts/zentao-api-map.json` 中配置 `resultObjectType`。同一 scoped-list 的各来源必须具有一致的有效类型。

## 提交信息

使用英文，格式为 `*|+|- <type>: <message>`，其中 `*` 表示修改，`+` 表示新增，`-` 表示移除。尽量注明相关的 PR 或 Issue，其他仓库的编号使用完整写法，例如 `easysoft/zentao-cli#32`。

## 真实环境测试

> 测试会在目标禅道中创建、修改和删除数据，请只在允许这些操作的环境运行。

默认的 `bun test` 不包含真实环境测试，需要单独运行：

```sh
bun run test:real
bun run test:real -- --keep-test-data   # 保留测试数据，供排查失败场景
```

### 配置

测试依次读取 `.env.local` 和 `env.local`，已有环境变量优先。这两个文件已被 Git 忽略，日志不输出密码或 Token。

| 变量 | 说明 |
| --- | --- |
| `ZENTAO_URL` 或 `ZENTAO_BASE_URL` | 必填，禅道站点地址。 |
| `ZENTAO_TOKEN` | API Token。未设置时必须提供账号和密码。 |
| `ZENTAO_ACCOUNT`、`ZENTAO_PASSWORD` | 登录账号和密码。 |
| `ZENTAO_REVIEWER` | 评审人账号。使用 Token 时，`ZENTAO_ACCOUNT` 和它至少设置一个，供负责人、成员和评审人字段使用。 |
| `ZENTAO_WORKFLOW_GROUP` | 项目流程 ID。默认复用现有 Scrum 项目的有效流程，没有时使用开源版的 `0`。付费版没有可复用流程时需要指定。 |
| `ZENTAO_TIMEOUT` | 请求超时时间，单位毫秒，默认 `30000`。 |
| `ZENTAO_INSECURE` | 设为 `1`、`true` 或 `yes` 时跳过 TLS 证书校验。 |
| `ZENTAO_KEEP_TEST_DATA` | 设为 `1`、`true`、`yes` 或 `on` 时保留测试数据，与 `--keep-test-data` 相同。 |

支持 `workflowgroup/productOptions` 的版本需要为当前账号提供至少一个已启用、非专属的产品流程。脚本自动选择第一个可用 ID。旧版创建产品时省略该字段。环境中还需有可读的知识条目，以及已配置的 GitFox 和向量检索服务。

### 覆盖范围

- 产品、项目集、项目、执行、计划，以及用户和团队成员维护。
- 研发需求、业务需求、用户需求、任务、Bug、测试用例和模块目录的增删改查、状态流转，以及产品/项目/执行范围的列表。当前登录账号还会送审并评审一条独立草稿。
- 用例库管理、结构化导入和步骤回读，任务工时的登记、批量登记、编辑和删除，任务开始与完成时的剩余工时。
- 当前账号、工时设置、附件归属和下载内容，应用详情和修改、构建、测试单、发布、反馈、工单、转化操作和待办。
- 使用独立构建、测试单和用例验证关联与指派。脚本通过 `db/tables` 和 `db/query` 只读核对本次测试单与用例的执行记录。关联失败会保留原错误，指派场景标为受阻。
- 个人、团队、产品、项目四类文档空间中的文档库、目录、文档，以及个人工作列表、会议和自定义合同工作流。
- 过程裁剪、质量保证计划和检查、不符合项、机会、交付物、基线、变更、周报、对象关联、项目流程和资源日历。
- 独立临时工作流及其字段、动作、标签、子表、数据源、验证规则、配置、发布和状态流转。
- 数据库元数据及临时产品的只读 SQL 查询、知识库和知识详情/搜索、代码空间、绑定临时产品的代码库和一次性 SSH 公钥。

### 数据创建与清理

认证后首先创建名称唯一的临时产品，需求、计划、项目、执行和其他业务数据均围绕该产品创建。全局配置类接口使用本次运行创建的独立数据。只能读取的知识库、代码空间和报告分类会复用环境已有配置。

某个接口或断言失败后，其他独立场景仍会执行。关闭项目前先清理本次任务流转产生的工时、项目文档的关联对象、文档、目录和自建库。最后按依赖顺序清理剩余数据，删除临时产品并通过产品列表确认删除结果。某条清理请求失败不会阻止后续清理，失败资源的 ID 会保存在报告中。

以下数据不会自动清理：

- 问题、风险、应用（含产品默认应用）、测试执行关联、代码库和 SSH 公钥缺少已注册的删除或解除关联接口。系统主库不能单独删除。`retainedResources` 记录运行标记、可确认的 ID 或名称及保留原因。SSH 私钥不会保存。
- 使用 `--keep-test-data` 时保留新增场景的数据，但原有生命周期场景中的“删除第二个任务”仍会执行。该模式不能作为完整删除覆盖的验收结果。

### 查看结果

每次运行会输出接口统计并写入 `coverage/real-env.json`，同时在 `coverage/real-env/` 保留带时间戳的报告。两者均已被 Git 忽略。

报告列出已执行、成功、失败、尚未测试的动作及实际访问的不同路径，同时记录临时产品 ID、退出码和耗时。动作只要出现一次失败就归入失败，即使另一组参数调用成功。

`scenarios` 分别记录场景通过（`success`）、失败（`fail`）和受阻（`blocked`）及原因。例如交付物选项为空时，查询成功，提交交付物和依赖它的场景受阻。`cleanedResources` 列出已清理的对象，`remainingResources` 列出仍待清理的对象，`cleanupErrors` 记录最终清理错误。完整运行结果以退出码和 `passed` 为准。

默认模式按当前注册表检查全部动作。接口失败、场景断言失败、清理失败或仍有未测试动作都会导致非零退出码。服务端模块缺失、工作流未发布、自定义必填字段、权限或外部服务异常均如实报错，不自动跳过。前置资源创建失败时，依赖它的动作会保留在 `untested` 中，不能计为通过。修复环境问题后请重新运行验证。
