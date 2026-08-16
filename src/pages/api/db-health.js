import { sql } from "drizzle-orm";
import { db } from "@/db/client";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const startedAt = Date.now();

  try {
    await db.execute(sql`select 1`);
    res.status(200).json({
      status: "ok",
      database: "connected",
      latencyMs: Date.now() - startedAt,
    });
  } catch (error) {
    res.status(503).json({
      status: "error",
      database: "unreachable",
      message: error.message,
    });
  }
}
