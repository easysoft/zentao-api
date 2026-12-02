// Rollup 会跳过直接转发的请求导出。通过本地绑定导出，让使用请求的消费者也加载注册表。
import { iteratePages, request } from './request/index.js';
import { readImageFile } from './request/read-image-file.js';

export { iteratePages, request, readImageFile };
export type { ObjectProp } from './modules/object-props.js';
export {
  defineModuleActions,
  defineModules,
  type DefineModulesOptions,
  type ExportRegistryOptions,
  type ExportedModuleAction,
  type ExportedModuleDefinition,
  exportRegistry,
  extendModuleAction,
  getModuleNames,
  isModuleName,
  getModule,
  getModuleAction,
  getModuleActionParams,
  getObjectProps,
} from './modules/registry.js';
export type { BuiltinRequestName, RequestParamsFor, RequestResultFor } from './request/index.js';
export type { ImageFileContent } from './request/read-image-file.js';
