import { sql, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { requireUser } from "@/lib/auth-guard";
import { createSessionCookie } from "@/lib/session";

// "Encerrar as outras sessões", sem uma tabela `sessions` para percorrer: o
// bump da época invalida todo cookie já emitido de uma vez (ver
// src/lib/session.js), e o request atual leva um cookie novo na resposta.
//
// Não pede a senha, ao contrário do `password/change` e do `DELETE me`: aqui a
// ação só *tira* acesso. No pior caso — cookie roubado — o atacante desconecta
// o dono, que reentra com a senha e derruba o atacante junto.
export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const user = await requireUser(req);
  if (!user) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }

  const [updated] = await db
    .update(users)
    .set({ sessionEpoch: sql`${users.sessionEpoch} + 1` })
    .where(eq(users.id, user.id))
    .returning();

  res.setHeader("Set-Cookie", createSessionCookie(updated));
  res.status(200).json({ status: "revoked" });
}
