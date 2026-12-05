import fs from "fs";
import path from "path";

// Load .env file into process.env if not already loaded
function loadEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, "utf8");
    const lines = envContent.split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx > 0) {
        const key = trimmed.substring(0, eqIdx).trim();
        let val = trimmed.substring(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  }
}

loadEnv();

import {
  getUserByEmail,
  createUser,
  updateUser,
  hashPassword,
  getDatabaseConfig,
} from "../src/lib/db";
import { buildPermissionsMap } from "../src/lib/constants";
import { UserRole } from "../src/types";

interface SeedAccount {
  email: string;
  password: string;
  role: UserRole;
}

const accountsToSeed: SeedAccount[] = [
  {
    email: "admin@gmail.com",
    password: "admin",
    role: "admin",
  },
  {
    email: "user@gmail.com",
    password: "user",
    role: "crew",
  },
];

async function seed() {
  const config = getDatabaseConfig();
  console.log(`\n🌱 Seeding database...`);
  console.log(`Dialect: ${config.dialect}`);
  if (config.connectionString) {
    const masked = config.connectionString.replace(/:([^:@]+)@/, ":****@");
    console.log(`Connection: ${masked}`);
  }

  for (const acc of accountsToSeed) {
    const cleanEmail = acc.email.trim().toLowerCase();
    const existing = await getUserByEmail(cleanEmail);

    const hashedPassword = hashPassword(acc.password);

    if (existing) {
      console.log(`Updating existing user: ${cleanEmail}`);
      await updateUser(existing.id, {
        role: acc.role,
        status: true,
        password: hashedPassword,
        ...buildPermissionsMap(true),
      });
      console.log(`✅ User updated: ${cleanEmail} (role: ${acc.role})`);
    } else {
      console.log(`Creating new user: ${cleanEmail}`);
      const created = await createUser({
        email: cleanEmail,
        role: acc.role,
        status: true,
        password: hashedPassword,
        ...buildPermissionsMap(true),
      });
      console.log(
        `✅ User created: ${cleanEmail} (id: ${created.id}, role: ${created.role})`,
      );
    }
  }

  console.log(`\n✨ Seeding completed successfully!\n`);
  process.exit(0);
}

seed().catch((err) => {
  console.error("❌ Seeding failed:", err);
  process.exit(1);
});
