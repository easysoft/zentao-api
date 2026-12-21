export type { ObjectProp } from './modules/object-props.js';
export {
  iteratePages,
  request,
  readImageFile,
  readFile,
  resolveFileReference,
  createFileLink,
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
export type { FileResponseType, ReadFileOptions, FileContent } from './request/read-file.js';
export type { CreateFileLinkOptions } from './request/file-link.js';
export type { FileReferenceSource, ResolveFileReferenceOptions, ResolvedFileReference } from './request/file-reference.js';
