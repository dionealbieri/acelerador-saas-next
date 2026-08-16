## Fases

### Fase 0 — Fundação de DX ✅

- [x] Lint/formatação padronizados (Prettier + EditorConfig + settings do editor)
- [x] CI básico (lint + build) no GitHub Actions

### Fase 1 — Infra de testes E2E ✅

Prioridade alta: é a rede de segurança que substitui o TypeScript. Escopo é API (HTTP/JSON), não UI/navegador.

- [x] Configurar Jest + `fetch` contra servidor de pé para chamar as rotas reais — `jest.config.js` + `e2e/setup/` sobem um `next dev` real num processo filho (`globalSetup`) e derrubam no fim (`globalTeardown`); os testes ficam em `e2e/<área>/*.test.js` (uma pasta por domínio — `auth/`, `organizations/`, `system/` — com `config.js`, `helpers/` e `setup/` compartilhados na raiz de `e2e/`) e batem via `fetch` em `http://localhost:3000`
- [x] Configurar pipeline de E2E no CI — `npm test` roda no `.github/workflows/ci.yml`
- [x] Definir convenção de fixtures/seed de dados para os testes — fechada na Fase 3 junto da modelagem de `users` (ver `e2e/helpers/` e a decisão "Banco de dados" acima)
- [x] Cobrir o fluxo golden-path da API como primeiro teste — `GET /api/health` (`src/pages/api/health.js`) + `e2e/system/health.test.js`, cobrindo "o sistema está de pé" antes de existir signup/auth

### Fase 2 — Infra de Banco de Dados & Docker ✅

Adiantada para antes da infra de email: banco é fundação para tudo que vem depois (auth, autorização, billing), então entra assim que a rede de segurança E2E existe.

- [x] Postgres local via `docker-compose` (só o banco — sem Dockerfile da aplicação) — `docker-compose.yml`, `npm run services:up`/`services:down` (ou `db:up`/`db:down` para subir/parar só o Postgres)
- [x] Configurar Drizzle: conexão, config de migrations — `drizzle.config.js`, `src/db/client.js`, `src/db/schema.js`, `npm run db:generate`/`db:migrate`/`db:push`/`db:studio`
- [x] Conexão pronta para produção serverless (Vercel): `DATABASE_URL` (pooled) para runtime com `max` baixo por instância e `prepare: false` (compatível com pgbouncer transaction pooling), `DATABASE_URL_UNPOOLED` (direto) reservado só pra migrations — ver comentários em `.env.example` e `src/db/client.js`
- [x] Cobertura E2E de conectividade: `GET /api/db-health` (`src/pages/api/db-health.js` + `e2e/system/db-health.test.js`) faz um `select 1` real contra o Postgres
- [x] Rodar Postgres também no CI para a suíte E2E (serviço no `.github/workflows/ci.yml`)
- [x] Definir convenção de fixtures/seed de dados para os testes E2E — fechada na Fase 3 (ver `e2e/helpers/`)
- [x] Documentar setup local — variáveis e comandos comentados em `.env.example`; guia de setup mais completo (README) fica pra Fase 8

### Fase 3 — Autenticação & Autorização + Infra de Email (em paralelo)

Os dois módulos avançam em paralelo, não em série — cadastro de usuário só é considerado pronto quando os dois existirem juntos. O teste E2E que fecha esta fase é o fluxo completo de cadastro: signup → email de confirmação (contra o SMTP fake) → confirmação → login. **Esse fluxo está fechado de ponta a ponta** — API com testes E2E verdes e telas reais no frontend (`/login`, `/signup`, `/confirm`, dashboard protegido), verificado manualmente num browser real (Playwright headless, sem erros de console, screenshots conferidas). O que falta é login social, a validação de env no boot (ver ENHANCEMENTS.md) e — descoberto na revisão feita ao fim da Fase 4 — **todo o caminho de recuperação**: o fluxo feliz está fechado, mas quem sai dele não tem saída (ver Fase 4.5). A migration deixou de ser item de acabamento e virou decisão de fim de MVP (ver "Banco de dados" acima).

**Testes E2E (escritos primeiro)**

- [x] Definir convenção de fixtures/seed de dados para os testes E2E (pendente desde a Fase 1) — `e2e/helpers/db.js` (`resetDb`/`createUser`/`closeDb`), `e2e/helpers/mail.js` (poll na API REST do Maildev), `e2e/helpers/cookies.js` (extrai cookie de sessão do `Set-Cookie`)
- [x] Escrever o teste E2E do fluxo de cadastro completo (signup → email de confirmação capturado no SMTP fake → confirmação → login) — `e2e/auth/signup-flow.test.js`
- [x] Escrever testes E2E de autorização via `can()`/`features` (rota liberada/negada conforme a coluna do usuário) — `e2e/organizations/authorization.test.js`, contra a rota de referência `GET /api/example/protected`
- [x] Escrever testes E2E do login alternativo por magic code — `e2e/auth/otp-login.test.js` (não previsto no escopo original da fase; entrou junto da decisão de método de login, ver "Autenticação" acima)
- [x] Escrever testes E2E de normalização de email — `e2e/auth/email-normalization.test.js` (8 casos: signup grava em minúsculas e sem espaços, email de confirmação vai ao endereço canônico, variante de caixa/espaços é rejeitada como duplicada, login e magic code resolvem a conta digitada em qualquer caixa). Não previsto no escopo original; entrou ao descobrir que o unique de `users.email` é case-sensitive — ver decisão "Email como identidade" acima
- [x] Escrever testes E2E dos timestamps de bookkeeping — `e2e/system/timestamps.test.js` (5 casos: insert carimba `updated_at` igual a `created_at` e mudança bumpa `updated_at` sem mexer em `created_at`, nas duas tabelas; consumo de token coberto nas duas rotas que o consomem — `confirm` e `otp/verify`). Não previsto no escopo original; entrou junto da convenção `created_at`/`updated_at` — ver decisão "Banco de dados" acima

**Auth & Autorização** (implementação até os testes acima passarem)

- [x] Modelo de dados: tabelas `users` e `verification_tokens` (Drizzle + PostgreSQL, `src/db/schema.js`) — primeira entidade real do template. Aplicado ao banco local via `npm run db:push`; migration ainda não foi gerada/commitada (`db:generate`/`db:migrate`) — ver decisão "Banco de dados" acima
- [x] Coluna `features` em `users` (array de strings `action:resource`, ex.: `read:billing`, `write:organization`) — autorização própria, sem serviço externo (ver decisão "Autorização" acima)
- [x] Helper único de checagem no server: `can(user, "action:resource")` — `src/lib/can.js`
- [x] Provider de auth — **decisão revista**: sem Auth.js/Clerk, implementação própria (ver decisão "Autenticação" acima). Email+senha e magic code de 6 dígitos prontos: `src/pages/api/auth/{signup,login,confirm,me}.js`, `src/pages/api/auth/otp/{request,verify}.js`
- [x] Fluxo de cadastro: signup → email de confirmação → confirmação de conta → login
- [x] Telas de auth no frontend: `/login` (abas "Senha"/"Código"), `/signup`, `/confirm` — `src/pages/{login,signup,confirm}.js`, formulários via `react-hook-form`+`zod` (ver decisão "UI" acima)
- [x] Proteção de rota: `/` (dashboard) via `getServerSideProps` + `requireUser` (`src/lib/auth-guard.js`) — redireciona pra `/login` sem sessão válida
- [x] Logout: `POST /api/auth/logout` (limpa o cookie) + botão "Sair" na sidebar — `src/pages/api/auth/logout.js`, `src/components/app-sidebar.jsx`
- [x] Colunas `created_at`/`updated_at` nas duas tabelas, com bump automático via `$onUpdate` do Drizzle — `src/db/schema.js` (helper `updatedAt()` compartilhado, define a convenção para tabelas futuras); ver decisão "Banco de dados" acima
- [x] Normalização canônica de email (trim + lowercase) num ponto único — `src/lib/email.js`, aplicado em `signup`/`login`/`otp/request`/`otp/verify` e no `emailSchema` dos formulários (ver decisão "Email como identidade" acima)

**Infra de Email (SMTP)** (implementação até os testes acima passarem)

- [x] Cliente SMTP com Nodemailer — `src/lib/mail.js`
- [x] Configuração via env vars (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) — `.env.example`
- [x] Helper central único de envio: `sendEmail({ to, subject, text, html? })` — `src/lib/mail.js`, texto puro por padrão
- [x] SMTP fake em dev: **Maildev**, versão pinada em `2.1.0` (`docker-compose.yml`, `npm run services:up`/`services:down`; `mail:up`/`mail:down` para só o Maildev) — a tag `latest` hoje resolve pra uma release candidate 3.x com API REST diferente (`/api/email` em vez de `/email`), por isso a versão ficou fixada

### Fase 3.5 — Identidade do produto & i18n

Numerada como 3.5, não 9, de propósito: precisa vir **antes** das Fases 4/5, que adicionam telas (convites, configurações, billing) e emails novos. Cada fase que passa sem isso multiplica a quantidade de string solta a extrair depois. Escopo definido, desenvolvimento posterior — ver decisão "Identidade do produto centralizada + i18n" acima.

**Config central** ✅

- [x] `src/config/site.js`: identidade (`name`, `shortName`, `tagline`, `description`, `url`, `locale`), ativos (logo, OG image, theme-color), contatos (`supportEmail`, nome de exibição do remetente), links legais (ainda `null`, sem página correspondente) + helpers `pageTitle()`/`absoluteUrl()`
- [x] `src/config/auth.js`: prazos e formato dos tokens — arquivo separado do `site.js` porque é regra de fluxo, não identidade de marca; a unidade humana (`24` horas, `10` minutos) é a fonte da verdade e os valores em ms são derivados dela
- [x] Trocar os literais "Acelerador SaaS" e o caminho `/logo.png` por leitura do config — `src/components/app-sidebar.jsx`, `src/components/auth-layout.jsx`
- [x] Mover `CONFIRMATION_TOKEN_TTL_MS` e `OTP_TTL_MS` das rotas para o config, com a copy derivando o prazo do valor — `src/pages/api/auth/signup.js`, `src/pages/api/auth/otp/request.js`
- [x] `otpLength` centralizado: alcance maior que o previsto — além de gerar o código, define o regex e a mensagem do `otpVerifySchema` (`src/lib/schemas/auth.js`) e o `maxLength`/placeholder/texto do formulário (`src/pages/login.js`), que repetiam o `6` em quatro lugares
- [x] Nome de exibição do remetente vindo do config, endereço continuando em `SMTP_FROM` — `src/lib/mail.js` (o env agora exige endereço nu, documentado no `.env.example`)

**Metadata / SEO** ✅

- [x] `<Head>` padrão no `_app.js`: title de fallback, description, Open Graph (`type`, `site_name`, `title`, `description`, `locale`, `image` absoluto), Twitter card, viewport
- [x] Título por página via `pageTitle(title)` nos layouts — `DashboardLayout` e `AuthLayout` já recebiam `title`, então nenhuma página precisou de `<Head>` próprio; o Next deduplica `<title>` sozinho e as `meta` levam `key` para o mesmo efeito
- [x] Favicon, apple-touch-icon e `theme-color` (claro/escuro) no `_document.js`
- [x] `lang` do `_document.js` lendo `siteConfig.locale`, não mais fixo
- [ ] `manifest` (PWA) — adiado: exige ícones 192/512 dedicados (hoje só existe `logo.png` 256×256) e um endpoint próprio para não duplicar nome/cores fora do config

**i18n** ✅ (só pt-BR — traduzir é passo do comprador)

- [x] Implementação própria, sem biblioteca — `src/lib/i18n.js` (~60 linhas: resolução de chave por caminho, interpolação de `{placeholder}`, fallback e aviso em dev) + `src/hooks/use-translations.jsx`. Mesma linha das outras decisões do template; plural e formatação de data/número, quando fizerem falta (Billing), saem do `Intl` nativo
- [x] `i18n` ligado no `next.config.mjs` com `locales: ["pt-BR"]` — é o que popula `router.locale`, de onde o hook lê o idioma ativo. Com um locale só, nenhuma URL ganha prefixo e a navegação não muda
- [x] Catálogo em `src/messages/pt-BR.js`, por área (`common`, `nav`, `dashboard`, `auth`, `emails`)
- [x] Strings da UI extraídas: sidebar, menu do usuário, `mode-toggle`, `/login`, `/signup`, `/confirm`, dashboard — incluindo `aria-label`s
- [x] Mensagens de validação dos formulários no catálogo: `src/lib/schemas/auth.js` virou fábrica `createAuthSchemas(t)`, porque o texto de erro precisa do tradutor do locale ativo, que só existe em tempo de render
- [x] Copy de email no catálogo, resolvida no servidor via `getTranslator()` — `src/pages/api/auth/signup.js`, `src/pages/api/auth/otp/request.js`
- [x] Emails traduzidos para pt-BR, fechando a contradição com o `lang="pt-BR"` e a UI em português. A suíte E2E não precisou de ajuste: extrai token e código por regex, não por texto
- [x] Convenção documentada no CLAUDE.md: nada de literal visível em componente ou rota
- [x] Texto de leitor de tela dos componentes shadcn traduzido (`ui/sidebar.jsx`, `ui/sheet.jsx`) — **divergência local do gerador**: `npx shadcn@latest add sidebar|sheet` sobrescreve e devolve o inglês, junto com o `cursor-default` do `dropdown-menu` (ver "Lint & Formatação")

### Fase 4 — Multi-tenancy

**Testes E2E (escritos primeiro)** ✅ — escritos, vermelhos até a implementação abaixo existir

- [x] `e2e/organizations/signup.test.js` — a invariante "toda conta nasce com uma organização": signup cria exatamente uma, com o usuário como `owner`; ela já é a ativa no primeiro login; a listagem só devolve as do próprio usuário; slugs distintos para nomes iguais; signup que falha (409) não deixa organização órfã
- [x] `e2e/organizations/scope.test.js` — isolamento entre tenants e o contrato do cookie `active_org`: troca de organização, recusa de troca para organização alheia (404), e as três formas de o cookie apontar para onde não deve (organização de outro, id inexistente, valor malformado) degradando para a organização default
- [x] `e2e/organizations/members.test.js` — convite e gestão: email com token, aceite por usuário existente, aceite depois do signup para email sem conta, token expirado/já usado/endereço errado, quem pode convidar, remoção de membro cortando acesso na requisição seguinte, recusa de remover o último owner
- [x] `e2e/organizations/authorization.test.js` atualizado — `features` na membership: o mesmo usuário tem a feature numa organização e não tem na outra, só trocando a ativa
- [x] `e2e/system/timestamps.test.js` estendido — as três tabelas novas seguem a convenção `created_at`/`updated_at`

**Implementação** (até os testes acima passarem) — suíte verde (62 testes)

- [x] Modelo de dados: `organizations`, `organization_members`, `organization_invitations` (`src/db/schema.js`, aplicado com `npm run db:push`) — ver decisão "Multi-tenancy" acima
- [x] `features` saiu de `users` e foi para `organization_members`; `can()` passou a receber a membership da organização ativa (`src/lib/can.js`, `src/pages/api/example/protected.js`). `GET /api/auth/me` passou a devolver só identidade (`id`/`email`) — o que o usuário pode fazer é resposta de `GET /api/organizations/current`
- [x] Organização default criada dentro da transação do signup, com nome vindo do catálogo (`src/lib/organizations.js`, `src/pages/api/auth/signup.js`); slug deriva do nome com sufixo aleatório em caso de colisão, via `onConflictDoNothing` (erro de unique dentro da transação abortaria o insert do usuário junto)
- [x] Resolução da organização ativa num helper único, no mesmo espírito do `requireUser` — `src/lib/organization-guard.js` (`getActiveMembership`, `getMembership`, `activeOrganizationCookie`)
- [x] Rotas: `GET /api/organizations`, `GET /api/organizations/current`, `POST /api/organizations/active`, `GET /api/organizations/:id/members`, `DELETE /api/organizations/:id/members/:userId`, `POST /api/organizations/:id/invitations`, `POST /api/invitations/accept`
- [x] Convite de membros por email (infra da Fase 3) — copy em `emails.organizationInvite`, TTL `inviteTokenTtlHours` em `src/config/auth.js`; reconvite substitui o convite pendente em vez de empilhar outro
- [ ] Tela `/invitations/accept` — o email de convite já aponta para ela; hoje a rota de API existe e a página não (Fase 6)
- [ ] UI: seletor de organização na sidebar e tela de membros (Fase 6)
- [ ] Transferir posse / trocar papel de membro (`PATCH` em membership) e renomear organização — deixados de fora da estrutura base; quando entrarem, `e2e/system/timestamps.test.js` ganha a asserção de bump de `updated_at` das duas tabelas

### Fase 4.5 — Recuperação de conta e sessão

Bloqueante para entregar o template a alguém. Saiu de uma revisão feita ao fim da Fase 4, que encontrou três problemas dentro do que já estava marcado como pronto — dois deles com consequência de segurança. O terceiro, a ausência de rate limiting, foi **separado como melhoria incremental** (ver [ENHANCEMENTS.md](ENHANCEMENTS.md)): depende de uma decisão de infra (onde guardar o contador) que não bloqueia nada do que está aqui.

**O beco sem saída da confirmação.** Quem se cadastra e perde o email de confirmação (ou deixa vencer as 24h do TTL) fica travado para sempre: `login` responde 403 porque `confirmedAt` é null (`src/pages/api/auth/login.js`), `otp/request` ignora o pedido porque também exige `confirmedAt` — e responde 200 para não vazar quais emails existem, então o usuário nem erro vê —, e um novo signup bate no 409 do unique de `users.email`. Não existe reenvio de confirmação, não existe "esqueci minha senha", não existe trocar senha ou email. É defeito de fluxo, não feature ausente. **É o primeiro item a ser trabalhado.**

**O magic code é força-brutável hoje.** `otp/verify` não conta tentativas e não há rate limiting em lugar nenhum: são 10⁶ combinações contra um endpoint aberto, viável em minutos para quem conhece um email cadastrado. O contador de tentativas por token fica aqui, porque não depende de infra nova — mata o código depois de N erros usando a linha de `verification_tokens` que já existe. O limite por IP/identificador, que é o que impede o atacante de simplesmente pedir códigos novos em loop, é o item de rate limiting em [ENHANCEMENTS.md](ENHANCEMENTS.md).

**Reset de senha obriga a revisitar a sessão stateless.** Trocar a senha hoje não invalida nada: o cookie assinado já emitido continua válido pelos 7 dias do TTL, então quem tomou a conta segue dentro depois do "reset" — o que torna o reset teatro. A correção que preserva a decisão original (sem tabela `sessions`) é uma coluna de época em `users`, embutida no payload assinado e conferida na leitura: o `requireUser` já faz o SELECT do usuário (`src/lib/auth-guard.js`), então a checagem sai de graça. Ver "Decisões em aberto".

**Testes E2E (escritos primeiro)** — os três primeiros escritos e **verdes** (26 testes novos; suíte em 88)

- [x] Reenvio de confirmação — `e2e/auth/confirm-resend.test.js`: conta não confirmada com token vencido recebe email novo e confirma; o reenvio **substitui** o token pendente em vez de empilhar (mesma regra do reconvite da Fase 4); resposta 200 genérica sem email para endereço desconhecido e para conta já confirmada
- [x] Reset de senha — `e2e/auth/password-reset.test.js`: pedido → email → nova senha → login com a nova funciona, com a antiga falha; token de uso único (400), vencido (410) e de `purpose` errado (400) recusados; conta não confirmada não recebe reset (o caminho dela é o reenvio, senão o reset vira uma segunda porta silenciosa para confirmar endereço)
- [x] Revogação — `e2e/auth/session-revocation.test.js`: sessão emitida antes do reset deixa de ser aceita na requisição seguinte, inclusive quando veio de login por OTP; sessão de outro usuário não é afetada; `password/change` revoga as sessões anteriores e **reemite** a do request que fez a troca
- [x] Tentativas de OTP — `e2e/auth/otp-login.test.js` (3 casos novos): `otpMaxAttempts` palpites errados queimam o código e o correto depois disso não entra mais; pedir um código novo devolve o acesso, com o contador zerado; e o pedido novo invalida o anterior
- [x] Exclusão de conta e revogação manual — `e2e/auth/account.test.js` (9 casos): `sessions/revoke` derruba as outras sessões, mantém a que pediu e não toca em outra conta; `DELETE me` recusa sem sessão (401) e com senha errada (403), apaga conta + tokens + a organização em que ela era o único membro, devolve 409 nomeando a organização quando é a única owner com gente dentro, passa quando sobra outra owner (organização intacta, sócio segue entrando) e deixa o convite pendente de pé com `invited_by_user_id` nulo

  A regra da **decisão fechada** precisou ser refinada antes de virar código: "409 quando é a única owner" bloquearia _toda_ exclusão, já que pela invariante do signup toda conta nasce dona da própria organização. O que decide é quem sobra dentro — ninguém sobra, a organização vai junto; sobra gente e ela é a única owner, 409. Com isso `PATCH` de papel/transferência de posse **deixa de ser pré-requisito**: a saída do 409 já existe hoje, que é remover os membros por `DELETE /api/organizations/:id/members/:userId`

**Implementação** (até os testes acima passarem)

- [x] `POST /api/auth/confirm/resend` (`src/pages/api/auth/confirm/resend.js`) — resposta 200 genérica como a de `otp/request`, para não virar oráculo de emails cadastrados
- [x] `POST /api/auth/password/forgot` + `POST /api/auth/password/reset` — reusam `verification_tokens` com o `purpose` `password_reset`, mesmo mecanismo de token; `forgot` responde 200 genérico, `reset` devolve 400 (inválido/já usado) e 410 (vencido), espelhando os códigos que `confirm` já usa. TTL em `passwordResetTokenTtlMinutes` (30 min, curto de propósito: o link troca a senha e derruba sessões)
- [x] `POST /api/auth/password/change` — 403 quando a senha atual não confere (o request está autenticado, o que falta é prova, não sessão) e `Set-Cookie` com a sessão reemitida na resposta
- [x] Coluna `session_epoch` em `users`, embutida no payload assinado (`userId.epoch.expiresAt.assinatura`) e conferida na leitura; reset e troca de senha bumpam a época. `getUserIdFromRequest` virou `readSessionFromRequest` e deixou de ser chamado fora do guard: `me` passou a usar `requireUser`, que é o único ponto que resolve sessão — rota que lê o cookie sozinha é rota onde a revogação silenciosamente não vale
- [x] `issueVerificationToken()`/`findVerificationToken()` num módulo único (`src/lib/verification-tokens.js`) com os `purpose` nomeados, e `sendConfirmationEmail()`/`sendPasswordResetEmail()` em `src/lib/auth-emails.js` — signup e reenvio mandam o mesmo email, e a URL escrita duas vezes é como as duas divergem. Emitir um token consome os pendentes do mesmo par usuário/purpose: um link vivo por fluxo, e o que vazou morre no pedido seguinte
- [x] Contador de tentativas no token de OTP — coluna `attempts` em `verification_tokens` e `otpMaxAttempts` (5) em `src/config/auth.js`. A checagem não coube na rota: `verify` procurava a linha **pelo hash do código**, e palpite errado não casa com linha nenhuma — não havia onde anotar a tentativa. Agora `verifyOtpToken()` (`src/lib/verification-tokens.js`) resolve o código pendente **pelo dono**, compara em memória e grava o erro; no N-ésimo, consome a linha. Isso exigiu um código vivo por conta, então `otp/request` passou a emitir via `issueVerificationToken()` em vez de inserir direto — o pedido novo substitui o pendente, mesma regra do reenvio e do reconvite, e é também a saída de quem queimou o código. As três falhas (errado, vencido, esgotado) continuam devolvendo o mesmo 401: distinguir "esgotado" contaria que a conta existe, que é o que o 200 genérico de `otp/request` se recusa a contar. Independente do rate limit por IP (ver [ENHANCEMENTS.md](ENHANCEMENTS.md)), que é o que fecha o lado do volume
- [x] `POST /api/auth/sessions/revoke` — "encerrar as outras sessões" sem tabela `sessions`: bump da época, cookie novo na resposta. Não pede senha, ao contrário do `password/change` e do `DELETE me`, porque só _tira_ acesso — no pior caso o atacante desconecta o dono, que reentra com a senha e o derruba junto
- [x] `DELETE /api/auth/me` — exclusão de conta (requisito de LGPD, ver Fase 8), no mesmo endereço que lê a conta em vez de uma rota `/account/delete` que inventaria um segundo nome pro mesmo recurso. Exige a senha atual (403), como o `password/change`, e aqui vale mais ainda por ser irreversível. A regra dos tenants ficou em `src/lib/account.js`, não na rota — é a parte difícil, e é o que qualquer outro caminho de exclusão vai querer reusar. As duas FKs que faltavam foram resolvidas no schema, não na rota: `verification_tokens.user_id` ganhou `onDelete: "cascade"` e `organization_invitations.invited_by_user_id` ganhou `set null` (o convite pendente é da organização, não de quem clicou em convidar) — assim nenhum caminho futuro de exclusão precisa lembrar de limpar tabela na mão
- [x] Telas `/forgot-password` e `/reset-password` (`src/pages/`), fechando a dívida do email de reset com uma página que não existia. `/forgot-password` não tem ramo de erro — a API responde 200 sempre, e uma tela que dissesse "conta não encontrada" devolveria o oráculo que a rota recusa dar. `/reset-password` lê o token via `getServerSideProps`, não `router.query`: em página estática o query só chega depois de montar, e o servidor renderizava o formulário enquanto o cliente trocava pela mensagem de erro — mismatch de hidratação real, visto no browser antes da correção. Link "Esqueci minha senha" adicionado à aba de senha do `/login`. Verificado num browser real (Playwright headless, claro e escuro, sem erro de console): pedido → email → link → nova senha → login com a nova, mais link já usado (400), vencido (410) e URL sem token
- [x] Reenvio de confirmação a partir do `/login` — o botão só aparece **depois do 403** de conta não confirmada, e reenvia para o endereço que levou o 403 (não para o campo em edição, que a pessoa pode ter mexido depois de ler o aviso). Não virou link permanente porque o 403 é o único momento em que reenviar faz sentido para quem está olhando
- [x] `/settings` (`src/pages/settings.js`) — três cartões: senha, sessões e exclusão. "Configurações" e "Billing" saíram da navegação lateral e foram para o dropdown do avatar, acima de "Sair": são telas **da conta**, e a navegação lateral é do produto — `navItems` e `accountItems` ficaram como listas separadas em `app-sidebar.jsx` justamente para uma tela nova não cair no lado errado por inércia. Sobrando só o Dashboard na lateral, o ramo `comingSoon` da sidebar virou código morto e saiu (o estado "em breve" do Billing agora vive no dropdown); o item ativo passou a sair de `router.pathname` em vez da flag fixa que marcava o dashboard para sempre, e o `<a>` virou `<Link>`. Verificado num browser real (Playwright headless, claro e escuro): senha errada (403), troca de senha com a aba seguindo conectada, revogação mantendo esta aba, 409 nomeando a organização que trava a exclusão, e exclusão levando ao `/login` com conta e organização vazia removidas do banco

### Fase 5 — Admin / backoffice de plataforma

O dashboard gerencial do dono do SaaS. **Eixo de permissão novo**: não é `role` da organização nem `features` da membership — as duas são escopadas ao tenant, e o admin de plataforma existe justamente para atravessá-los. Confundir os eixos é como um `features: ["read:everything"]` numa membership vira acesso global por acidente; por isso a checagem de staff é um guard separado, não um caso especial do `can()`.

**Dividida em duas metades, por dependência de dado.** As métricas que fazem um dashboard gerencial valer a pena — MRR, churn, distribuição de planos, conversão de trial — só existem depois da Fase 5.5. A metade estrutural vem **antes** do billing, e a analítica depois.

**Por que a metade estrutural passou à frente do billing.** Não é só ordem de dependência: é o que torna o template vendável antes de existir gateway. Com um admin capaz de criar conta na mão e conceder acesso, o dono do SaaS já opera o produto — cobra por fora (Pix, boleto, contrato, venda consultiva), cadastra o cliente e libera. O Stripe passa a ser a automatização de uma operação que já funciona, e não o pré-requisito para ela existir. Para o público do template — quem está começando e vai ter os primeiros clientes na mão — essa é a ordem que corresponde à realidade da primeira venda. Também é a metade que não depende de decisão de terceiro: gateway envolve conta aprovada, chaves e webhook público; o admin depende só do nosso código.

**Consequência que precisa ser desenhada agora, não depois:** se o acesso pode ser concedido na mão, `features` passa a ter **duas fontes de escrita** — o admin e, mais tarde, o webhook do Stripe. Sem uma marca de origem na concessão, o primeiro webhook que rodar sobrescreve silenciosamente a venda feita por fora, e o cliente que pagou no Pix perde o acesso. Ver "Decisões em aberto".

**Metade estrutural** (antes da Fase 5.5) — em andamento: acesso, cadastro, reenvio, bloqueio e um mini-dashboard de usuários (total/ativos/inativos) no ar (28 testes novos, suíte em 121); concessão de `features` e as telas de detalhe ficam para depois

_Permissão e acesso à área_

- [x] E2E: usuário comum (e anônimo) recebem 404 em `/admin` e em `/api/admin/*` — mesma razão do 404 de organização alheia, não confirmar sequer que a área existe (`e2e/admin/access.test.js`, `e2e/admin/users.test.js`)
- [x] Coluna `platform_role` em `users` + guard `requireStaff()` ao lado do `requireUser` — colapsa "sem sessão" e "sem permissão" no mesmo 404 (ver "Decisões em aberto")
- [x] **Como nasce o primeiro admin** — ninguém pode se auto-promover pela UI, então vem de fora dela: `npm run db:seed` (`ADMIN_EMAIL`/`ADMIN_PASSWORD` no `.env`, senha gerada e impressa uma vez se omitida). Idempotente — promove a conta em vez de duplicar se ela já existir (`src/db/seed.js`)
- [x] Layout `/admin` separado do `DashboardLayout` do tenant (`AdminLayout` — sem sidebar por enquanto, só links de texto; ainda não vale a estrutura com duas páginas na área)

_Gestão de contas — o que substitui o billing enquanto ele não existe_

- [x] E2E: admin cria conta, a pessoa recebe o link, define a senha e entra; o endereço fica confirmado sem passar pelo fluxo de confirmação normal
- [x] E2E: conta bloqueada perde acesso **na requisição seguinte**, não só no próximo login (`e2e/admin/status.test.js`)
- [x] `POST /api/admin/users` — criação de conta pelo admin, reusando `createOrganizationWithOwner()` dentro da mesma transação do signup. Uma segunda rota que monte usuário + organização por conta própria é a forma garantida de as duas divergirem
- [x] Definição de senha pelo convidado: token em `verification_tokens` com `purpose` novo (`account_setup`), mesmo mecanismo do 4.5. Consumir o link é prova de posse do endereço, então ele carimba `confirmed_at` junto — a conta criada pelo admin não precisa de um segundo email de confirmação (`/account-setup`, `POST /api/auth/account-setup`)
- [x] Bloquear/desbloquear conta: coluna `disabled_at` em `users`, checada no `requireUser` — e também em `login`/`otp/request`/`otp/verify`, senão a conta bloqueada simplesmente entra de novo com a senha que já tinha. Bloquear **bumpa `session_epoch`** junto, senão o bloqueio só vale quando a sessão atual expirar — sete dias depois. Admin não pode bloquear a própria conta (`disableUser`/`enableUser`, `src/lib/admin-users.js`)
- [x] Reenviar link de acesso / disparar reset de senha em nome do cliente — o suporte que o dono do SaaS vai precisar dar na primeira semana. Três desfechos conforme o estado da conta (link de setup, confirmação normal ou reset de senha), derivados do que já existe em `verification_tokens` em vez de uma coluna nova só para registrar a origem (`resendAccess`, `src/lib/admin-users.js`)

_Visão do produto_

- [x] Listagem de usuários com busca (por email) e paginação (`/admin/users`, `GET /api/admin/users`)
- [x] Detalhe do usuário: Nome, email, data de confirmação, último login.

### Fase 5.5 — Billing ✅ (falta só recibo por email)

**Vem depois da metade estrutural da Fase 5**: com o admin de pé, o produto já é operável e vendável na mão, e o Stripe automatiza uma operação existente em vez de ser a condição para ela existir (ver o porquê na Fase 5).

**Stripe é o único gateway.** Não há camada de abstração para trocar de provedor (Asaas etc.) — seria abstração para um segundo gateway que não existe, na contramão do resto do template (sem camada especulativa antes de um segundo caso real de uso). O que mantém o template **não** 100% amarrado ao Stripe não é uma abstração de gateway, é a criação de conta pela mão do admin (Fase 5) continuar existindo em paralelo: cobrar por fora (Pix, boleto, contrato) e liberar acesso na mão segue sendo caminho válido, o Stripe só automatiza o caso comum.

**`features` tem duas fontes de escrita, cada uma na sua coluna.** `organization_members.manual_features` é a concessão manual do admin, nunca escrita pelo webhook; `plans.features` é a metade que o Stripe controla via plano assinado. `getMembership`/`getActiveMembership` (`src/lib/organization-guard.js`) somam as duas num `features` só na leitura, então `can()` (`src/lib/can.js`) e todo caller enxergam um único campo. Ver "Decisões em aberto" na Fase 5 para o racional por trás da separação.

**Limites numéricos, além de features.** Plano grátis com teto por recurso, premium ilimitado, intermediário livre pro comprador definir — mesma forma de `can()`/`features`, só que pra número: `plans.limits` é um `jsonb` de chave arbitrária → cap (chave ausente ou `null` = ilimitado), e `getLimit`/`withinLimit` (`src/lib/limits.js`) são o par exato de `can()`. O recurso em si (`"exampleItems"` no template) é decisão do comprador — o template só entrega o mecanismo, igual `features` já fazia (`GET /api/example/limited`, `src/pages/api/example/limited.js`, réplica de `GET /api/example/protected` para limite).

**Testes E2E (escritos primeiro)** — verdes, suíte em 155 testes (129 já existentes + 26 novos)

- [x] `e2e/billing/default-plan-assignment.test.js` — toda organização nova (signup e criação pelo admin) nasce assinando o plano padrão, sem tocar o Stripe
- [x] `e2e/billing/plans-admin.test.js` — acesso (404 pra quem não é staff), criação de plano grátis sem nenhum objeto no Stripe, criação de plano pago com Product+Price reais, troca de preço arquivando o Price antigo e criando um novo, exclusividade do plano padrão, validação (interval obrigatório em plano pago, chave duplicada)
- [x] `e2e/billing/subscription-checkout.test.js` — leitura da assinatura atual, checkout restrito a quem administra a organização (owner/admin), sessão de Checkout real com Customer real persistido, portal de cobrança (409 antes do primeiro checkout, sessão real depois)
- [x] `e2e/billing/webhook-sync.test.js` — os quatro eventos tratados (`checkout.session.completed`, `customer.subscription.{updated,deleted}`, `invoice.payment_failed`), idempotência (mesmo evento entregue duas vezes só aplica uma), assinatura inválida rejeitada sem gravar nada, e o teste que prova a decisão das "duas fontes": uma feature concedida na mão sobrevive a uma sincronização de plano que não a concede
- [x] `e2e/billing/limits.test.js` — bloqueia ao atingir o limite do plano, nunca bloqueia quando o plano não menciona o recurso

Sem mock, sem Stripe CLI: as chamadas que legitimamente falam com o Stripe (criar Product/Price, Checkout, Customer, Portal) batem na API real de test mode; webhook é o único caso que não dá pra receber de verdade num CI — os eventos são montados e assinados localmente (`e2e/helpers/stripe.js`, `Stripe.webhooks.generateTestHeaderString`) e enviados direto pra rota, que verifica a assinatura de verdade.

**Implementação** (até os testes acima passarem)

- [x] Modelo de dados: `plans` (preço em centavos, `interval`, `trialDays`, `stripeProductId`/`stripePriceId`, `features`, `limits` jsonb, `active`, `isDefault`, `sortOrder`), `subscriptions` (uma por organização, criada na mesma transação de `createOrganizationWithOwner` — `src/lib/organizations.js`), `stripe_events` (log de idempotência de webhook) — `src/db/schema.js`, aplicado via `db:push` manual (ver nota abaixo)
- [x] Integração com Stripe: `src/lib/stripe-client.js` (único arquivo que importa o pacote `stripe`, cliente lazy pra não exigir `STRIPE_SECRET_KEY` em quem nunca vende plano pago), `src/lib/plans.js` (CRUD de plano + sync — Price é imutável no Stripe, então trocar preço cria um Price novo e arquiva o antigo, "aposentando" quem já assina em vez de forçar migração), `src/lib/billing.js` (checkout, portal, handlers de webhook)
- [x] `POST /api/webhooks/stripe` — corpo cru (bodyParser desligado, a verificação de assinatura precisa dele), idempotente via `stripe_events`, trata os quatro eventos citados acima
- [x] Rotas admin: `GET/POST /api/admin/plans`, `PATCH /api/admin/plans/[id]` — únicas rotas do admin com validação zod no servidor (`src/lib/schemas/plans.js`), desvio deliberado do padrão hand-rolled de `/api/admin/users/*`, justificado pela complexidade do input (preço/intervalo cruzados, mapa de limites livre)
- [x] Rotas tenant: `GET /api/billing/subscription`, `POST /api/billing/checkout`, `POST /api/billing/portal` — leitura aberta a qualquer membro, mudança restrita a quem administra a organização (`canManageMembers`)
- [x] Admin UI: `/admin/plans` — lista, cria/edita plano (preço, intervalo, trial, features, limites como texto `chave=valor`, ativo, padrão); terceiro link de texto no header do `AdminLayout` (`admin-layout.jsx`) — três destinos ainda cabem sem virar sidebar
- [x] Tenant UI: `/billing` — plano atual com status, trocar de plano (Checkout), gerenciar cobrança (Portal); item `billing` da sidebar deixou de ser `comingSoon` (`app-sidebar.jsx`)
- [x] Seed dos dois planos padrão: `npm run db:seed:plans` (`src/db/seed-plans.js`) cria Free (`limits: {"exampleItems": 3}`, grátis, sem tocar o Stripe) e Premium (ilimitado, R$99/mês, Product+Price reais). Script deliberadamente isolado do resto de `src/lib` — roda com `node` puro, e a maior parte de `src/lib` importa via alias `@/`, que só o bundler do Next resolve; `node` sozinho não sabe o que é isso. A lógica de sync com o Stripe está duplicada aqui em vez de importada de `src/lib/plans.js` por essa razão — mesmo motivo que já levava `src/db/seed.js` a nunca tocar `@/`
- [ ] Recibos/notificações de billing via infra de email da Fase 3 — adiado: não tem teste E2E cobrindo ainda, e enviar de dentro do handler do webhook tem o mesmo problema que o item de workers/cron já flagra pro signup (SMTP lento/fora do ar vira efeito colateral de um webhook que o Stripe vai re-tentar); decidir junto desse item em ENHANCEMENTS.md em vez de resolver isolado aqui

**Higiene do ambiente de teste real do Stripe.** Rodar E2E contra a API de test mode de verdade cria objetos de verdade — sem isso, cada `npm test` deixava Products/Prices reais acumulando na conta. Corrigido depois de detectado (a conta chegou a acumular ~20 Products órfãos de execuções anteriores à correção):

- [x] `resetDb()`/`closeDb()` (`e2e/helpers/db.js`) arquivam (Stripe não deixa apagar Product com Price associado) qualquer Product/Price que a tabela `plans` local ainda referencia antes de truncar — checado em duas execuções seguidas da suíte sem crescer a contagem de Products ativos na conta
- [x] Guarda contra chave live: `e2e/setup/global-setup.js` recusa subir o servidor de E2E se `STRIPE_SECRET_KEY` não começar com `sk_test_` — protege o processo `next dev` inteiro (é ele que atende as rotas reais durante os testes), não só as chamadas feitas pelos helpers de teste
- [x] `npm run stripe:listen` (`stripe listen --forward-to localhost:3000/api/webhooks/stripe`) — pra testar manualmente no browser (checkout real → webhook real chegando local), documentado no `.env.example` junto de `STRIPE_WEBHOOK_SECRET`

**Migrations continuavam via `db:push`** nesta fase, mesma decisão de sempre até então (ver "Banco de dados") — a rename de `features` para `manual_features` foi aplicada à mão via SQL neste ambiente porque o prompt interativo do `drizzle-kit push` (rename vs. drop+recreate) não roda fora de um TTY; quem aplicou em outro ambiente precisou responder "rename", não "recriar", ou perderia toda feature concedida na mão que já existisse. Isso já está fechado: a Fase 8 gerou e commitou a primeira migration, cobrindo esse schema (`manual_features` incluso).

### Fase 6 — UI / Design System

Deixou de ser fase sequencial: entregar a tela junto da rota virou critério de pronto de toda fase (ver decisão "Definição de pronto" acima). O que fica aqui é o que é de fato design system.

- [x] Biblioteca de componentes reutilizáveis (shadcn/ui) + Recharts para gráficos
- [x] Tema claro/escuro consistente (CSS variables + next-themes)
- [x] Sidebar + esqueleto da área autenticada (`/` = dashboard, sem landing page)
- [x] Telas de autenticação: login (senha + código), cadastro, confirmação de conta — construídas junto da Fase 3 (`src/pages/{login,signup,confirm}.js`), ver decisão "Autenticação" acima
- [ ] Tela de customização de tema/cores pelo owner do SaaS (depende de multi-tenancy — Fase 4)
- [x] Configurações (`/settings`, Fase 4.5) e billing (`/billing`, Fase 5.5) — as duas telas de conta previstas aqui já estão no ar
- [ ] Onboarding e conteúdo real do dashboard (entra quando houver dado pra mostrar)
