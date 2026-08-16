import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }

  return postgres(connectionString, {
    // Each serverless function instance should hold few connections of its
    // own — the upstream pooler (pgbouncer on Vercel Postgres/Neon) is what
    // actually protects Postgres from a connection-count blowup as
    // instances scale under load. Locally there's no pooler, so a higher
    // ceiling is harmless and keeps concurrent E2E requests fast.
    max: process.env.NODE_ENV === "production" ? 1 : 10,
    idle_timeout: 20,
    connect_timeout: 10,
    // Required when DATABASE_URL points at a transaction-mode pooler:
    // prepared statements aren't supported across pooled transactions.
    // Harmless against a direct connection too, so one code path covers both.
    prepare: false,
  });
}

// `next dev` hot-reloads modules on every file change; without caching the
// client on globalThis each reload would open a fresh Postgres connection
// and leak the old one, eventually exhausting local max_connections too.
const globalForDb = globalThis;

const client = globalForDb.__dbClient ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForDb.__dbClient = client;
}

export const db = drizzle(client, { schema });
