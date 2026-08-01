export { openDatabase, type DatabaseHandle, type EngineDb } from './db/connection.js';
export { appendEvent, listEvents, type EventInput, type EngineEvent } from './db/events.js';
export * as dbSchema from './db/schema.js';
export {
  loadPackFromDir,
  loadSchemaPack,
  SchemaPackLoadError,
  PACK_MANIFEST_FILENAME,
} from './schema-pack/loader.js';
export {
  initInstance,
  openInstance,
  InstanceError,
  INSTANCE_CONFIG_FILENAME,
  type Instance,
  type InstanceConfig,
  type InitInstanceOptions,
} from './instance/instance.js';
export {
  registerSource,
  getSourceByRef,
  SourceRegistrationError,
  type RegisterSourceInput,
  type RegisteredSource,
} from './sources/registry.js';
