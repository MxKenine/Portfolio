// Applique le schéma SQL (et, en option, les données de démonstration).
// Usage : node db/migrate.js            → schema.sql
//         node db/migrate.js --seed     → schema.sql + seed.sql
import "dotenv/config";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import Database from "./Database.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sqlDir = path.join(__dirname, "..", "sql");

export async function runSqlFile(db, fileName) {
  const sql = await fs.readFile(path.join(sqlDir, fileName), "utf8");
  await db.query(sql);
  console.log(`✔ ${fileName} appliqué`);
}

async function main() {
  const db = new Database(process.env.DATABASE_URL, {
    ssl: process.env.DATABASE_SSL === "true",
  });
  try {
    await runSqlFile(db, "schema.sql");
    if (process.argv.includes("--seed")) {
      await runSqlFile(db, "seed.sql");
    }
  } finally {
    await db.close();
  }
}

// Lancé directement (pas importé par un test)
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("✘ Migration échouée :", err.message);
    process.exit(1);
  });
}
