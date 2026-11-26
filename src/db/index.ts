import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

export const sql = neon(process.env.DATABASE_URL || "postgresql://user:pass@localhost:5432/luqma");
export const db = drizzle(sql, { schema });
