import type { ModuleActionMethod, ModuleActionResultType, ModuleActionType } from '../types/module.js';

/** Defaults for a known action type. Explicit methods and result types take precedence. */
export const ACTION_DEFAULTS = {
  list:   { method: 'get',    resultType: 'list' },
  get:    { method: 'get',    resultType: 'object' },
  create: { method: 'post',   resultType: 'object' },
  update: { method: 'put',    resultType: 'object' },
  delete: { method: 'delete', resultType: 'text' },
  action: { method: 'post',   resultType: 'text' },
} as const satisfies Record<ModuleActionType, { method: ModuleActionMethod; resultType: ModuleActionResultType }>;
