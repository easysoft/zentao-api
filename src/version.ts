declare const __ZENTAO_API_BUILD__: string;
declare const __ZENTAO_API_VERSION__: string;

/**
 * 构建标识，由构建脚本通过 `__ZENTAO_API_BUILD__` 注入。
 *
 * 发布包使用 ISO 8601 格式的 UTC 构建时间。直接从源码运行时默认为 `'development'`。
 */
export const BUILD = typeof __ZENTAO_API_BUILD__ === 'string' ? __ZENTAO_API_BUILD__ : 'development';

/**
 * SDK 版本号，由构建脚本通过 `__ZENTAO_API_VERSION__` 注入。
 *
 * 发布包使用 `package.json` 中的版本号。直接从源码运行时默认为 `'0.0.0-dev'`。
 */
export const VERSION = typeof __ZENTAO_API_VERSION__ === 'string' ? __ZENTAO_API_VERSION__ : '0.0.0-dev';
