const { BASE_URL } = require("../config");
const {
  resetDb,
  createUser,
  createUserWithOrganization,
  addMember,
  createInvitation,
  createVerificationToken,
  findUserByEmail,
  findVerificationTokens,
  findAllOrganizations,
  findInvitations,
  closeDb,
} = require("../helpers/db");
const { extractSessionCookie } = require("../helpers/cookies");

const PASSWORD = "correct-horse-battery";

async function login(email, password = PASSWORD) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return extractSessionCookie(res);
}

function revokeSessions(cookie) {
  return fetch(`${BASE_URL}/api/auth/sessions/revoke`, {
    method: "POST",
    headers: { cookie },
  });
}

function deleteAccount(cookie, body) {
  return fetch(`${BASE_URL}/api/auth/me`, {
    method: "DELETE",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
}

function me(cookie) {
  return fetch(`${BASE_URL}/api/auth/me`, { headers: { cookie } });
}

function updateProfile(cookie, body) {
  return fetch(`${BASE_URL}/api/auth/me`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
}

describe("account settings", () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  describe("PATCH /api/auth/me", () => {
    it("refuses without a session", async () => {
      expect((await updateProfile("", { name: "New Name" })).status).toBe(401);
    });

    it("rejects a blank name", async () => {
      const email = "rename-blank@example.com";
      await createUserWithOrganization({ email, password: PASSWORD });
      const cookie = await login(email);

      expect((await updateProfile(cookie, { name: "   " })).status).toBe(422);
    });

    it("updates the display name", async () => {
      const email = "rename@example.com";
      await createUserWithOrganization({
        email,
        password: PASSWORD,
        userName: "Old Name",
      });
      const cookie = await login(email);

      const res = await updateProfile(cookie, { name: "New Name" });
      expect(res.status).toBe(200);
      expect((await res.json()).name).toBe("New Name");

      expect((await findUserByEmail(email)).name).toBe("New Name");
    });
  });

  describe("POST /api/auth/sessions/revoke", () => {
    it("kills the other sessions and keeps the one that asked", async () => {
      const email = "revoke-others@example.com";
      await createUserWithOrganization({ email, password: PASSWORD });

      const phone = await login(email);
      const laptop = await login(email);

      const res = await revokeSessions(laptop);
      expect(res.status).toBe(200);

      // "Encerrar as sessões" nunca significa "me desconecte da aba em que
      // cliquei" — a resposta traz o cookie reemitido, mesma regra do
      // password/change.
      const reissued = extractSessionCookie(res);
      expect(reissued).toBeTruthy();

      expect((await me(phone)).status).toBe(401);
      expect((await me(laptop)).status).toBe(401);
      expect((await me(reissued)).status).toBe(200);
    });

    it("refuses without a session", async () => {
      expect((await revokeSessions("")).status).toBe(401);
    });

    it("leaves other accounts alone", async () => {
      await createUserWithOrganization({
        email: "revoke-mine@example.com",
        password: PASSWORD,
      });
      await createUserWithOrganization({
        email: "revoke-theirs@example.com",
        password: PASSWORD,
        slug: "revoke-theirs",
      });

      const mine = await login("revoke-mine@example.com");
      const theirs = await login("revoke-theirs@example.com");

      await revokeSessions(mine);

      expect((await me(theirs)).status).toBe(200);
    });
  });

  describe("DELETE /api/auth/me", () => {
    it("refuses without a session", async () => {
      expect(
        (await deleteAccount("", { currentPassword: PASSWORD })).status
      ).toBe(401);
    });

    it("refuses when the password does not match", async () => {
      const email = "delete-wrong-password@example.com";
      await createUserWithOrganization({ email, password: PASSWORD });
      const cookie = await login(email);

      const res = await deleteAccount(cookie, { currentPassword: "not-it" });

      // 403, não 401: a sessão é válida: o que falta é a prova de que quem
      // segura o cookie também sabe a senha. Mesmo critério do password/change.
      expect(res.status).toBe(403);
      expect(await findUserByEmail(email)).toBeTruthy();
    });

    it("erases the account, its tokens and the organization it was alone in", async () => {
      const email = "delete-solo@example.com";
      const { user } = await createUserWithOrganization({
        email,
        password: PASSWORD,
      });
      await createVerificationToken({
        userId: user.id,
        purpose: "password_reset",
      });
      const cookie = await login(email);

      expect(
        (await deleteAccount(cookie, { currentPassword: PASSWORD })).status
      ).toBe(200);

      expect(await findUserByEmail(email)).toBeUndefined();
      // A organização não sobrevive ao único membro: ninguém poderia entrar
      // nela de novo, e um tenant sem membro nenhum é lixo que só cresce.
      expect(await findAllOrganizations()).toHaveLength(0);
      expect(await findVerificationTokens(user.id)).toHaveLength(0);
      // A sessão morre junto — `requireUser` não acha mais a linha do usuário.
      expect((await me(cookie)).status).toBe(401);
    });

    it("blocks the last owner of an organization that still has members", async () => {
      const email = "delete-last-owner@example.com";
      const { user, organization } = await createUserWithOrganization({
        email,
        password: PASSWORD,
      });
      const other = await createUser({
        email: "delete-bystander@example.com",
        password: PASSWORD,
      });
      await addMember({ organizationId: organization.id, userId: other.id });

      const cookie = await login(email);
      const res = await deleteAccount(cookie, { currentPassword: PASSWORD });

      // Nem apaga o tenant dos outros nem promove ninguém sozinho: a saída é
      // remover os membros (ou passar a posse) antes.
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.organizations).toEqual([
        { id: organization.id, name: organization.name },
      ]);

      expect(await findUserByEmail(email)).toBeTruthy();
      expect(await findAllOrganizations()).toHaveLength(1);
      expect((await me(cookie)).status).toBe(200);
    });

    it("goes through when another owner is left behind, keeping the organization", async () => {
      const email = "delete-co-owner@example.com";
      const { user, organization } = await createUserWithOrganization({
        email,
        password: PASSWORD,
      });
      const partner = await createUser({
        email: "delete-partner@example.com",
        password: PASSWORD,
      });
      await addMember({
        organizationId: organization.id,
        userId: partner.id,
        role: "owner",
      });

      const cookie = await login(email);
      expect(
        (await deleteAccount(cookie, { currentPassword: PASSWORD })).status
      ).toBe(200);

      expect(await findUserByEmail(email)).toBeUndefined();
      expect(await findAllOrganizations()).toHaveLength(1);

      // O sócio que ficou continua entrando na organização.
      const partnerCookie = await login("delete-partner@example.com");
      const currentRes = await fetch(`${BASE_URL}/api/organizations/current`, {
        headers: { cookie: partnerCookie },
      });
      expect(currentRes.status).toBe(200);
      expect((await currentRes.json()).id).toBe(organization.id);
    });

    it("keeps a pending invitation the deleted account had sent", async () => {
      const email = "delete-inviter@example.com";
      const { user, organization } = await createUserWithOrganization({
        email,
        password: PASSWORD,
      });
      const partner = await createUser({
        email: "delete-inviter-partner@example.com",
        password: PASSWORD,
      });
      await addMember({
        organizationId: organization.id,
        userId: partner.id,
        role: "owner",
      });
      await createInvitation({
        organizationId: organization.id,
        email: "delete-invitee@example.com",
        invitedByUserId: user.id,
      });

      const cookie = await login(email);
      expect(
        (await deleteAccount(cookie, { currentPassword: PASSWORD })).status
      ).toBe(200);

      // O convite pendente não é do inviter, é da organização — some o
      // crédito de quem chamou, não o convite.
      const [invitation] = await findInvitations(organization.id);
      expect(invitation).toBeTruthy();
      expect(invitation.invitedByUserId).toBeNull();
    });
  });
});
