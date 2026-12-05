// Re-export all database functions, types, and config from modular database layer
import * as db from "./db/index";

export * from "./db/index";
export { db };
export default db;
