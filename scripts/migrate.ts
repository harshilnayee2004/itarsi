import { getAdapter, getDatabaseConfig } from "../src/lib/db";

async function main() {
  const cfg = getDatabaseConfig();
  console.log(`[db:migrate] Starting migration for dialect="${cfg.dialect}"...`);
  const adapter = getAdapter();
  const t0 = Date.now();
  await adapter.init();
  const ms = Date.now() - t0;
  console.log(`[db:migrate] Completed idempotent schema migration in ${ms}ms.`);
  await adapter.close();
}

main().catch((err) => {
  console.error("[db:migrate] Migration failed:", err);
  process.exit(1);
});
