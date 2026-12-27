export type {
  LifecycleEvent,
  HookContext,
  BeforeToolCallResult,
  HookHandler,
  HookErrorPolicy,
  HookRegistryConfig,
} from './types.js';
export { HookRegistry } from './hook-registry.js';
export {
  createRedactionHook,
  redactHookContext,
  registerRedactionHooks,
} from '../redaction/middleware.js';
export type { RedactionHookOptions, SanitizedHookSnapshot } from '../redaction/middleware.js';
