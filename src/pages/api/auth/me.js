import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { requireUser } from "@/lib/auth-guard";
import { verifyPassword } from "@/lib/password";
import { clearSessionCookie } from "@/lib/session";
import { deleteAccount } from "@/lib/account";

export default async function handler(req, res) {
  if (
    req.method !== "GET" &&
    req.method !== "PATCH" &&
    req.method !== "DELETE"
  ) {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  // Goes through the same guard as every other authenticated route instead of
  // reading the cookie itself: the epoch check lives there, and a route that
  // resolves the session on its own is a route where revocation silently
  // doesn't apply.
  const user = await requireUser(req);
  if (!user) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }

  if (req.method === "DELETE") {
    await handleDelete(req, res, user);
    return;
  }

  if (req.method === "PATCH") {
    await handleUpdate(req, res, user);
    return;
  }

  // Identity only. What the caller may *do* now depends on the organization
  // they're acting in, and that's what GET /api/organizations/current answers.
  res.status(200).json({ id: user.id, name: user.name, email: user.email });
}

// No password check here, unlike DELETE/password-change below: this only
// changes a display field, not something that grants access.
async function handleUpdate(req, res, user) {
  const { name: rawName } = req.body ?? {};
  const name = typeof rawName === "string" ? rawName.trim() : "";
  if (!name) {
    res.status(422).json({ error: "name is required" });
    return;
  }

  const [updated] = await db
    .update(users)
    .set({ name })
    .where(eq(users.id, user.id))
    .returning();

  res.status(200).json({
    id: updated.id,
    name: updated.name,
    email: updated.email,
  });
}

// A conta é o recurso, então apagá-la é DELETE no mesmo endereço que a lê —
// não uma rota `/account/delete` que inventaria um segundo nome para ela.
async function handleDelete(req, res, user) {
  const { currentPassword } = req.body ?? {};
  if (!currentPassword) {
    res.status(422).json({ error: "currentPassword is required" });
    return;
  }

  // Mesma regra do password/change, e aqui vale ainda mais: a ação é
  // irreversível, então o cookie sozinho não pode bastar.
  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    res.status(403).json({ error: "Current password does not match" });
    return;
  }

  const result = await deleteAccount(user.id);

  if (result.status === "blocked") {
    res.status(409).json({
      error: "Sole owner of an organization with other members",
      organizations: result.organizations,
    });
    return;
  }

  // A sessão já morreu junto com a linha do usuário (`requireUser` não a acha
  // mais); limpar o cookie é só não deixar o browser carregando um crachá de
  // uma conta que não existe.
  res.setHeader("Set-Cookie", clearSessionCookie());
  res.status(200).json({ status: "deleted" });
}
