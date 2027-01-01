import path from "path";
import fs from "fs";
import { DatabaseConfig } from "./types";

function resolveDefaultSqlitePath(): string {
  const candidatePaths = [
    path.resolve(process.cwd(), "firozpur_railway_sim.db"),
    path.resolve(process.cwd(), "firozpur_railway_sim"),
    path.resolve(
      "c:/Users/admin/Desktop/Dhvanit/vr-demo/crew/firozpur_railway_sim.db",
    ),
    path.resolve(
      "c:/Users/admin/Desktop/Dhvanit/vr-demo/crew/firozpur_railway_sim",
    ),
  ];

  for (const p of candidatePaths) {
    try {
      if (fs.existsSync(/*turbopackIgnore: true*/ p)) {
        return p;
      }
    } catch {
      // Ignore file system check error
    }
  }

  return path.resolve(process.cwd(), "firozpur_railway_sim.db");
}

export function getDatabaseConfig(): DatabaseConfig {
  const rawUrl = (
    process.env.DATABASE_POOL_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.DATABASE_URL ||
    process.env.DB_URL ||
    process.env.POSTGRES_URL ||
    process.env.SQLITE_PATH ||
    ""
  ).trim();

  if (!rawUrl) {
    return {
      dialect: "sqlite",
      filePath: resolveDefaultSqlitePath(),
    };
  }

  // Check for PostgreSQL protocol
  if (
    rawUrl.startsWith("postgres://") ||
    rawUrl.startsWith("postgresql://") ||
    rawUrl.startsWith("postgres+pool://")
  ) {
    const isCloudOrSsl =
      rawUrl.includes("sslmode=require") ||
      rawUrl.includes("ssl=true") ||
      rawUrl.includes("neon.tech") ||
      rawUrl.includes("supabase.co") ||
      rawUrl.includes("railway.app") ||
      rawUrl.includes("render.com") ||
      rawUrl.includes("rds.amazonaws.com");

    return {
      dialect: "postgres",
      connectionString: rawUrl,
      ssl: isCloudOrSsl ? { rejectUnauthorized: false } : undefined,
    };
  }

  // Check for SQLite connection string or file path
  let sqlitePath = rawUrl;
  if (sqlitePath.startsWith("sqlite://")) {
    sqlitePath = sqlitePath.replace("sqlite://", "");
  } else if (sqlitePath.startsWith("sqlite:")) {
    sqlitePath = sqlitePath.replace("sqlite:", "");
  } else if (sqlitePath.startsWith("file:")) {
    sqlitePath = sqlitePath.replace("file:", "");
  }

  // Remove URL query params if any in file path (e.g. ?mode=rwc)
  if (sqlitePath.includes("?")) {
    sqlitePath = sqlitePath.split("?")[0];
  }

  const resolvedPath = path.isAbsolute(sqlitePath)
    ? sqlitePath
    : path.resolve(/*turbopackIgnore: true*/ process.cwd(), sqlitePath);

  return {
    dialect: "sqlite",
    filePath: resolvedPath,
    connectionString: rawUrl,
  };
}
