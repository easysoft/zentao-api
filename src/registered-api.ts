// 这里的公开 API 依赖内置注册表初始化。单独导入低层客户端时打包器可以移除整个入口。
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
export {
  iteratePages,
  request,
  type BuiltinRequestName,
  type RequestParamsFor,
  type RequestResultFor,
} from './request/index.js';
export { readImageFile, type ImageFileContent } from './request/read-image-file.js';
