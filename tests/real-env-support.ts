import { getModuleAction } from '../src/index';
import { positiveID } from '../src/request/write-outcome';
import { isRecord } from '../src/utils/object';

export interface RealEnvRuntimeOptions {
  keepTestData: boolean;
}

export interface RealEnvLogEnvironment {
  envFiles: readonly string[];
  baseUrl: string;
  authMode: 'token' | 'account-password';
  account?: string;
  reviewer?: string;
  timeout?: number;
  insecure?: boolean;
  keepTestData: boolean;
  token?: string;
  password?: string;
}

export interface RealEnvLogger {
  environment(info: RealEnvLogEnvironment): void;
  step(name: string, details?: Record<string, unknown>): void;
  result(details?: Record<string, unknown>): void;
  info(message: string, details?: Record<string, unknown>): void;
}

export interface RealEnvTestRun {
  cmd: string[];
  env: Record<string, string>;
}

const TRUE_VALUES = new Set(['1', 'true', 'yes', 'on']);

export function formatRealEnvError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const body = (error as { details?: { body?: unknown } } | null)?.details?.body;
  if (typeof body !== 'string') return message;
  try {
    const detail = JSON.parse(body)?.message;
    return detail === undefined ? message : `${message}: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`;
  } catch { return message; }
}

export function deliverableOption(data: unknown): number | undefined {
  if (Array.isArray(data) && !data.length) return undefined;
  if (!isRecord(data)) throw new Error('Expected a deliverable ID map or an empty array.');
  const keys = Object.keys(data);
  for (const key of keys) {
    if (!/^[1-9]\d*$/.test(key) || !positiveID(key)) throw new Error(`Invalid deliverable definition ID "${key}".`);
    if (typeof data[key] !== 'string') throw new Error(`Invalid name for deliverable definition #${key}.`);
  }
  return keys.length ? Number(keys[0]) : undefined;
}

export function validateRealEnvResponse(
  response: { status: string; message?: string; data?: unknown },
  resultType?: 'list' | 'object' | 'text' | 'deliverableOptions',
): void {
  if (response.status !== 'success') throw new Error(response.message ?? 'ZenTao API returned failure.');
  if (response.data && typeof response.data === 'object' && 'result' in response.data && response.data.result === 'fail') {
    throw new Error(`ZenTao API returned result=fail: ${JSON.stringify(response.data)}`);
  }
  if (typeof response.data === 'string' && /<[^>]+>|Fatal error|ERROR:/i.test(response.data)) {
    const text = response.data.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    throw new Error(`Expected JSON API response, got an HTML/error page: ${text.slice(Math.max(0, text.lastIndexOf('ERROR:')), Math.max(0, text.lastIndexOf('ERROR:')) + 600)}`);
  }
  if (resultType === 'deliverableOptions') deliverableOption(response.data);
  if (resultType === 'list' && !Array.isArray(response.data)) {
    throw new Error('Expected API data to be an array.');
  }
  if (resultType === 'object' && (!response.data || typeof response.data !== 'object' || Array.isArray(response.data))) {
    throw new Error('Expected API data to be an object.');
  }
}

export class RealEnvBlocked extends Error {
  override name = 'Blocked';
}

interface RealEnvScenario {
  name: string;
  outcome: 'success' | 'fail' | 'blocked';
  reason?: string;
}

export function createRealEnvCoverage(actions: readonly string[]) {
  const calls: { action: string; outcome: 'success' | 'fail'; route?: string; error?: string }[] = [];
  const scenarios: RealEnvScenario[] = [];
  return {
    scenario(name: string, run: () => Promise<void>) {
      // Register up front so a setup failure does not leave an empty report.
      const scenario: RealEnvScenario = { name, outcome: 'blocked', reason: 'Scenario did not run.' };
      scenarios.push(scenario);
      return async () => {
        try {
          await run();
          scenario.outcome = 'success';
          delete scenario.reason;
        } catch (error) {
          scenario.outcome = error instanceof RealEnvBlocked ? 'blocked' : 'fail';
          scenario.reason = formatRealEnvError(error);
          throw error;
        }
      };
    },
    record(action: string, outcome: 'success' | 'fail', route?: string, error?: string) {
      if (!actions.includes(action)) throw new Error(`Unregistered API action: ${action}`);
      calls.push({ action, outcome, route, error });
    },
    report() {
      const failed = [...new Set(calls.filter(call => call.outcome === 'fail').map(call => call.action))].sort();
      const successful = [...new Set(calls.filter(call => call.outcome === 'success').map(call => call.action))].filter(action => !failed.includes(action)).sort();
      return {
        total: actions.length,
        exercised: new Set(calls.map(call => call.action)).size,
        successful,
        failed,
        untested: actions.filter(action => !successful.includes(action) && !failed.includes(action)).sort(),
        routes: [...new Set(calls.filter(call => call.outcome === 'success' && call.route).map(call => call.route!))].sort(),
        calls,
        scenarios,
      };
    },
  };
}

export interface RealEnvResource {
  requestName: `${string}/${string}`;
  id: number;
  createdBy?: `${string}/${string}`;
  taskID?: number;
}

export interface RetainedResource {
  api: string;
  id?: number;
  name?: string;
  marker: string;
  productID?: number;
  projectID?: number;
  executionID?: number;
  testtaskID?: number;
  caseID?: number;
  reason: string;
}

export function testRunQuery(tables: Record<string, unknown>[], testtaskID: number, caseID: number): string {
  const names = tables.map(row => row.name).filter(name => typeof name === 'string' && /^(?:[a-zA-Z0-9_]+_)?testrun$/.test(name));
  if (names.length !== 1) throw new RealEnvBlocked('Could not identify a unique test run table for assignment verification.');
  if (!positiveID(testtaskID) || !positiveID(caseID)) throw new Error('Expected positive test task and case IDs.');
  return `SELECT id, task, \`case\`, assignedTo FROM \`${names[0]}\` WHERE task = ${testtaskID} AND \`case\` = ${caseID}`;
}

export function transitionEffortIDs(rows: Record<string, unknown>[], taskID: number, comment: string): number[] {
  return rows.flatMap(row => {
    const id = positiveID(row.id);
    return id && row.objectType === 'task' && positiveID(row.objectID) === taskID && row.work === comment ? [id] : [];
  });
}

/** Only this run's project fixtures, with references removed before their documents. */
export function projectDocumentCleanup(resources: readonly RealEnvResource[]): RealEnvResource[] {
  const order = [
    'baseline/create', 'nc/createProject', 'nc/createExecution', 'deliverable/create',
    'doc/createProjectDoc', 'doc/createProjectModule', 'doc/createProjectLib',
  ];
  return order.flatMap(action => resources.filter(resource => resource.createdBy === action));
}

export function assertTemporaryProjectLibrary(lib: Record<string, unknown>, id: number, projectID: number, marker: string) {
  if (positiveID(lib.id) !== id || positiveID(lib.project) !== projectID || (lib.main !== 0 && lib.main !== '0')
    || !marker || typeof lib.name !== 'string' || !lib.name.startsWith(`${marker} `)) {
    throw new Error(`Cannot verify temporary non-main library #${id} in project #${projectID}.`);
  }
}

/** Keep cleaning after a failed deletion, including the product at the end of the dependency chain. */
export async function cleanupRealEnvResources(
  resources: readonly RealEnvResource[],
  remove: (resource: RealEnvResource) => Promise<unknown>,
): Promise<{ errors: string[]; remaining: RealEnvResource[] }> {
  const errors: string[] = [];
  const remaining: RealEnvResource[] = [];
  const seen = new Set<string>();
  for (const resource of resources) {
    const key = `${resource.requestName} #${resource.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    try { await remove(resource); }
    catch (error) {
      errors.push(`${key}: ${error instanceof Error ? error.message : String(error)}`);
      remaining.push(resource);
    }
  }
  return { errors, remaining };
}

export function ticketActivationCount(ticket: Record<string, unknown>): number {
  const value = ticket.activatedCount;
  const count = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
    throw new Error('ticket/get did not return a non-negative integer activatedCount.');
  }
  return count;
}

export async function resolveProductWorkflow(
  version: string,
  getList: (name: 'workflowgroup/productOptions') => Promise<Record<string, unknown>[]>,
): Promise<{ workflowGroup?: number }> {
  if (!getModuleAction('workflowgroup', 'productOptions', { version })) return {};
  // The SDK already filters out paused and exclusive workflows and orders eligible IDs ascending.
  const options = await getList('workflowgroup/productOptions');
  for (const option of options) {
    const workflowGroup = positiveID(option.id);
    if (workflowGroup) return { workflowGroup };
  }
  throw new RealEnvBlocked('Cannot create the temporary product. No enabled, non-exclusive product workflow is available to this account.');
}

export function resolveRealEnvWorkflowGroup(
  projects: readonly Record<string, unknown>[],
  configured?: string,
): number {
  const project = projects.find((item) => (
    item.model === 'scrum' && Number.isSafeInteger(Number(item.workflowGroup)) && Number(item.workflowGroup) > 0
  ));
  const workflowGroup = Number(configured ?? project?.workflowGroup ?? 0);
  if (!Number.isSafeInteger(workflowGroup) || workflowGroup < 0 || configured?.trim() === '') {
    throw new Error('ZENTAO_WORKFLOW_GROUP must be a non-negative integer.');
  }
  return workflowGroup;
}

export function resolveRealEnvRuntimeOptions(
  argv: readonly string[] = Bun.argv,
  env: Record<string, string | undefined> = process.env,
): RealEnvRuntimeOptions {
  const envValue = env.ZENTAO_KEEP_TEST_DATA?.trim().toLowerCase();

  return {
    keepTestData: argv.includes('--keep-test-data') || TRUE_VALUES.has(envValue ?? ''),
  };
}

export function createRealEnvTestRun(
  bunExecutable: string,
  argv: readonly string[] = Bun.argv,
  env: Record<string, string | undefined> = process.env,
): RealEnvTestRun {
  const options = resolveRealEnvRuntimeOptions(argv, env);
  const nextEnv: Record<string, string> = {};

  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined) nextEnv[key] = value;
  }
  if (options.keepTestData) {
    nextEnv.ZENTAO_KEEP_TEST_DATA = '1';
  }

  return {
    cmd: [bunExecutable, 'test', './tests/real-env.ts'],
    env: nextEnv,
  };
}

function formatValue(value: unknown): string {
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (value === undefined || value === null || value === '') return '(unset)';
  return String(value);
}

function formatDetails(details?: Record<string, unknown>): string {
  if (!details) return '';
  const entries = Object.entries(details)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${formatValue(value)}`);
  return entries.length > 0 ? ` ${entries.join(' ')}` : '';
}

export function createRealEnvLogger(write: (line: string) => void = console.log): RealEnvLogger {
  let stepNumber = 0;

  return {
    environment(info) {
      write('[real-env] Environment');
      write(`[real-env]   envFiles: ${formatValue(info.envFiles)}`);
      write(`[real-env]   baseUrl: ${formatValue(info.baseUrl)}`);
      write(`[real-env]   auth: ${info.authMode}`);
      write(`[real-env]   account: ${formatValue(info.account)}`);
      write(`[real-env]   reviewer: ${formatValue(info.reviewer)}`);
      write(`[real-env]   timeout: ${formatValue(info.timeout)}ms`);
      write(`[real-env]   insecureTLS: ${formatValue(info.insecure)}`);
      write(`[real-env]   keepTestData: ${formatValue(info.keepTestData)}`);
    },
    step(name, details) {
      stepNumber += 1;
      write(`[real-env] Step ${String(stepNumber).padStart(2, '0')} ${name}${formatDetails(details)}`);
    },
    result(details) {
      write(`[real-env]   result:${formatDetails(details)}`);
    },
    info(message, details) {
      write(`[real-env] ${message}${formatDetails(details)}`);
    },
  };
}
