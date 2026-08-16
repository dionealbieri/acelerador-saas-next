import { count, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { organizations, organizationMembers, users } from "@/db/schema";

// Exclusão de conta, num ponto só porque a parte difícil não é apagar a linha
// — é decidir o que acontece com os tenants que a pessoa deixa para trás.
//
// Toda conta nasce dona da própria organização (invariante do signup), então
// uma regra do tipo "recusa se for owner" recusaria *todo mundo*, para sempre.
// O que decide é quem sobra dentro:
//
//   - ninguém sobra          → a organização vai junto. Um tenant sem membro
//                              nenhum não tem como ser acessado de novo
//   - sobra gente, e ela é   → 409. Não dá para apagar o tenant dos outros nem
//     a única owner            para promover alguém no lugar dela sem ser
//                              perguntado. A saída existe hoje: remover os
//                              membros (DELETE .../members/:userId) e cair no
//                              primeiro caso
//   - sobra gente, e há      → segue: a organização continua administrável
//     outra owner              sem ela
//
// O resto some por FK: `organization_members` e `verification_tokens` têm
// cascade, e `organization_invitations.invited_by_user_id` vira null.
export async function deleteAccount(userId) {
  const memberships = await db
    .select({
      organizationId: organizationMembers.organizationId,
      name: organizations.name,
      role: organizationMembers.role,
    })
    .from(organizationMembers)
    .innerJoin(
      organizations,
      eq(organizations.id, organizationMembers.organizationId)
    )
    .where(eq(organizationMembers.userId, userId));

  const organizationIds = memberships.map((m) => m.organizationId);

  const headcount = organizationIds.length
    ? await db
        .select({
          organizationId: organizationMembers.organizationId,
          members: count(),
          owners:
            sql`count(*) filter (where ${organizationMembers.role} = 'owner')`.mapWith(
              Number
            ),
        })
        .from(organizationMembers)
        .where(inArray(organizationMembers.organizationId, organizationIds))
        .groupBy(organizationMembers.organizationId)
    : [];

  const byOrganization = new Map(
    headcount.map((row) => [row.organizationId, row])
  );

  const blocked = [];
  const emptied = [];

  for (const membership of memberships) {
    const { members, owners } = byOrganization.get(membership.organizationId);

    if (members === 1) {
      emptied.push(membership.organizationId);
    } else if (membership.role === "owner" && owners === 1) {
      blocked.push({ id: membership.organizationId, name: membership.name });
    }
  }

  if (blocked.length) return { status: "blocked", organizations: blocked };

  await db.transaction(async (tx) => {
    if (emptied.length) {
      await tx.delete(organizations).where(inArray(organizations.id, emptied));
    }
    await tx.delete(users).where(eq(users.id, userId));
  });

  return { status: "deleted" };
}
