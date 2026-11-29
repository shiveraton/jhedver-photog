import { readFile } from "node:fs/promises";
import { neon } from "@neondatabase/serverless";
import { settings, photos } from "./src/data.ts";

if (!process.env.DATABASE_URL_UNPOOLED) {
  throw new Error("DATABASE_URL_UNPOOLED is required for schema setup.");
}

const sql = neon(process.env.DATABASE_URL_UNPOOLED);
const schema = await readFile(new URL("./schema.sql", import.meta.url), "utf8");
const statements = schema.split(";").map(value => value.trim()).filter(Boolean);
await sql.transaction(statements.map(statement => sql.query(statement)));
await sql`INSERT INTO studio (id, data) VALUES ('portfolio', ${JSON.stringify({ settings, photos })}::jsonb) ON CONFLICT (id) DO NOTHING`;
console.log("Neon schema ready: studio, inquiries, rate-limit index. Existing portfolio preserved.");
