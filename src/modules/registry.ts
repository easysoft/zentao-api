// 模块注册表的统一出入口（barrel）。
// 实际实现按职责拆分：
// - ./registry-store —— 共享运行时状态与 克隆/冻结/合并/校验 等底层原语（内部使用）。
// - ./define         —— 定义/写入模块（defineModules / defineModuleActions / extendModuleAction）。
// - ./override       —— 内置覆盖/扩展（基于 define，随 SDK 发布并在加载/重置时自动应用）。
// - ./query          —— 获取模块信息（getModule / getModuleAction / getModuleNames / isModuleName）。
import { request } from '../request/index.js';
import { applyBuiltinOverrides } from './override.js';
import { resetState } from './registry-store.js';

export {
  type DefineModulesOptions,
  defineModules,
  defineModuleActions,
  extendModuleAction,
} from './define.js';

applyBuiltinOverrides(request);

// 让按需导入请求 API 的打包器保留此模块的内置注册表初始化。
export { request, iteratePages } from '../request/index.js';
export { readImageFile } from '../request/read-image-file.js';
export { readFile } from '../request/read-file.js';
export { createFileLink } from '../request/file-link.js';
export { resolveFileReference } from '../request/file-reference.js';

/** 将运行时注册表还原为生成的模块和 SDK 内置覆盖。 @internal */
export function resetModuleDefinitions(): void {
  resetState();
  applyBuiltinOverrides(request);
}

export {
  getModule,
  getModuleAction,
  getModuleActionParams,
  getModuleNames,
  isModuleName,
  getObjectProps,
} from './query.js';

export {
  type ExportRegistryOptions,
  type ExportedModuleAction,
  type ExportedModuleDefinition,
  exportRegistry,
} from './export.js';
