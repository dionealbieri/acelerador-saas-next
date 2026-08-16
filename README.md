# Acelerador SaaS

Template de SaaS em Next.js com autenticação, multi-tenancy, autorização,
billing (Stripe) e emails prontos para produção. JavaScript puro (sem
TypeScript), Postgres + Drizzle, shadcn/ui — pensado para clonar e customizar,
não para instalar como dependência.

O racional de cada decisão (por que Drizzle e não Prisma, por que auth própria
em vez de Auth.js, por que sem TypeScript, etc.) está em [FUNDAMENTOS.md](FUNDAMENTOS.md).
O estado atual do projeto — o que já está pronto e o que falta — está em
[ROADMAP.md](ROADMAP.md).

## Stack

- **Next.js 16** (Pages Router) + React 19 — o App Router não existe nesta
  versão do template; ver `AGENTS.md` antes de mexer em rotas.
- **PostgreSQL + Drizzle ORM** — schema em `src/db/schema.js`, sem client
  gerado.
- **Autenticação própria** — email+senha e código de 6 dígitos por email, sem
  Auth.js/Clerk. Sessão é um cookie assinado (HMAC), sem tabela `sessions`.
- **Multi-tenancy** — toda conta pertence a uma ou mais organizações;
  autorização por `features` (`action:resource`) na membership.
- **Stripe** — billing por assinatura, único gateway suportado.
- **shadcn/ui + Tailwind CSS v4 + Recharts** — tema 100% via CSS variables.
- **SMTP via Nodemailer** — qualquer provedor SMTP, sem API proprietária.
- **Testes E2E com Jest** — só E2E, contra rotas HTTP reais; sem testes
  unitários (ver `ROADMAP.md` para o porquê).

## Pré-requisitos

- Node 24+
- Docker (para Postgres e Maildev locais via `docker-compose.yml`)
- Uma conta Stripe em **test mode** — só necessária se for testar planos
  pagos/checkout localmente; o resto da aplicação funciona sem ela.
- Git/Github

## Setup local

1. **Clonar e instalar dependências**

   ```bash
   git clone <url-do-repositório>
   cd saas-sdk-nextjs
   npm install
   ```

2. **Configurar variáveis de ambiente**

   ```bash
   cp .env.example .env
   ```

   Preencha pelo menos:
   - `AUTH_SECRET` — qualquer valor aleatório longo (`openssl rand -hex 32`).
   - `ADMIN_EMAIL` — o email que vai virar o primeiro admin da plataforma no
     passo 5.

   O resto dos valores padrão do `.env.example` já aponta para os serviços
   locais do `docker-compose.yml` e funciona sem alteração. Cada variável tem
   um comentário no próprio arquivo explicando para que serve — a lista
   completa, com o que é obrigatório em produção, está em
   [docs/DEPLOY.md](docs/DEPLOY.md).

3. **Subir Postgres e Maildev**

   ```bash
   npm run services:up
   ```

   Maildev captura todo email enviado localmente (confirmação de cadastro,
   código de login, convites, reset de senha) — nada sai para uma caixa real.
   Veja os emails capturados em <http://localhost:1080>.

4. **Aplicar o schema no banco**

   ```bash
   npm run db:migrate
   ```

   Em desenvolvimento o schema é aplicado direto (`drizzle-kit push`), sem
   passar pelas migrations versionadas em `src/db/migrations/` — é mais rápido
   para iterar. Migrations existem e são usadas em CI/produção; ver
   [docs/DEPLOY.md](docs/DEPLOY.md#banco-de-dados-e-migration) para o porquê
   dos dois caminhos convivendo.

5. **Criar o primeiro admin da plataforma**

   ```bash
   npm run db:seed
   ```

   Promove a conta de `ADMIN_EMAIL` a admin (criando-a se não existir).
   Idempotente — pode rodar de novo sem duplicar nada. Se `ADMIN_PASSWORD`
   ficar em branco no `.env`, uma senha é gerada e impressa uma vez no
   terminal.

6. **(Opcional) Popular os planos padrão**

   ```bash
   npm run db:seed:plans
   ```

   Cria os planos `free` e `premium` usados pelas telas de billing/admin.
   Exige `STRIPE_SECRET_KEY` (test mode) preenchido no `.env`, mesmo para o
   plano grátis — só o plano `premium` de fato cria Product/Price no Stripe.

7. **Rodar o servidor**

   ```bash
   npm run dev
   ```

   Abra <http://localhost:3000>. Sem sessão, qualquer rota protegida
   redireciona para `/login`.

## Comandos úteis

| Comando                                 | O que faz                                                             |
| --------------------------------------- | --------------------------------------------------------------------- |
| `npm run dev`                           | Sobe o Next.js em modo dev                                            |
| `npm run build`                         | Build de produção                                                     |
| `npm run start`                         | Roda o build de produção                                              |
| `npm run lint`                          | ESLint (`eslint .`) — `next lint` foi removido no Next 16             |
| `npm run format` / `format:check`       | Prettier (escreve / só verifica)                                      |
| `npm test`                              | Suíte E2E completa (sobe um `next dev` real na porta 3100)            |
| `npm run services:up` / `services:down` | Sobe/derruba Postgres + Maildev                                       |
| `npm run db:up` / `db:down`             | Só o Postgres                                                         |
| `npm run mail:up` / `mail:down`         | Só o Maildev                                                          |
| `npm run db:push`                       | Aplica o schema atual direto no banco (dev)                           |
| `npm run db:generate`                   | Gera uma nova migration a partir do diff do schema                    |
| `npm run db:migrate`                    | Aplica as migrations versionadas (CI/produção)                        |
| `npm run db:studio`                     | Abre o Drizzle Studio (browser de dados)                              |
| `npm run db:seed`                       | Cria/promove o primeiro admin (`ADMIN_EMAIL`)                         |
| `npm run db:seed:plans`                 | Cria os planos padrão `free`/`premium`                                |
| `npm run stripe:listen`                 | Encaminha webhooks reais do Stripe para `localhost:3000` (Stripe CLI) |

## Testes

Only E2E — a suíte bate em `http://localhost:3100` com `fetch`, sem importar
handler de rota nem mockar nada. Rodar com:

```bash
npm test
```

`jest.config.js` sobe um `next dev` real (`e2e/setup/`) antes da suíte e
derruba depois; os arquivos ficam em `e2e/<área>/*.test.js` (uma pasta por
domínio). Precisa de Postgres e Maildev de pé (`npm run services:up`) e, para
a suíte `e2e/billing/*`, de `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET` de
test mode preenchidos. Detalhes de convenção (fixtures, timeout de teste que
espera email, etc.) estão em `CLAUDE.md` e `FUNDAMENTOS.md`.

## Estrutura do projeto

```
src/
  config/       identidade do produto e regras de auth (site.js, auth.js)
  db/           schema Drizzle, migrations, scripts de seed
  lib/          lógica de servidor: auth, autorização (can/limits), billing,
                organizações, email, i18n
  messages/     catálogo de textos (pt-BR)
  hooks/        hooks React (ex.: useTranslations)
  pages/        rotas — Pages Router; pages/api/* são as rotas de API
  components/   componentes React, incluindo ui/ (shadcn)
  styles/       globals.css — tema via CSS variables
e2e/            testes E2E, uma pasta por domínio + helpers/config compartilhados
```

## Guia de customização

Nada de texto visível fica hardcoded em componente ou rota — a convenção está
detalhada em `CLAUDE.md`. Pontos de entrada para adaptar o template a um
produto novo:

### Identidade do produto

`src/config/site.js` — nome, descrição, URL pública, logo/OG, cor de tema,
email de suporte e links legais. É o que muda por produto (versionado); o que
muda por ambiente continua em env var (`APP_URL`, `SMTP_*`, `DATABASE_URL*`).
Troque `public/logo.png` (256×256) junto.

### Prazos e regras de autenticação

`src/config/auth.js` — TTL de tokens (confirmação, código de login, reset de
senha, convite, setup de conta pelo admin) e tamanho do código de login. A
unidade humana (horas/minutos) é a fonte da verdade; os valores em ms são
derivados dela e a copy dos emails lê o mesmo valor, então não há como o texto
e o TTL real divergirem.

### Textos e idioma (i18n)

`src/messages/pt-BR.js`, lido via `useTranslations(namespace)` em componentes
e `getTranslator()` em rotas de API. O template acompanha só pt-BR; adicionar
um segundo idioma é:

1. Criar `src/messages/<locale>.js` com o mesmo formato.
2. Registrar o catálogo em `catalogs` (`src/lib/i18n.js`).
3. Adicionar o locale em `i18n.locales` no `next.config.mjs`.

Zod messages vêm de `createAuthSchemas(t)` (`src/lib/schemas/auth.js`), não de
constante solta — o texto de erro precisa do tradutor do locale ativo.

### Tema e cores

100% via CSS variables em `src/styles/globals.css` (base color zinc), dark
mode por classe (`next-themes`, não só `prefers-color-scheme`). Trocar a
paleta é editar as variáveis (`--primary`, `--background`, etc.) nos blocos
`:root` e `.dark` — nenhum componente tem cor hardcoded em `className`.

### Componentes de UI

Adicionados via `npx shadcn@latest add <componente>` (gera `.jsx` puro, sem
TypeScript — `components.json`), não instalados como pacote. Todo botão/role
Radix já ganha `cursor: pointer` por uma regra global; não adicione
`cursor-pointer` por componente, e note que re-adicionar `dropdown-menu` ou os
componentes de sidebar/sheet reverte edições locais (cursor, textos de leitor
de tela traduzidos) — ver `CLAUDE.md`.

### Autorização (`features`)

`can(membership, "action:resource")` (`src/lib/can.js`) é o único ponto de
checagem. `features` é resolvido na leitura da membership
(`getMembership`/`getActiveMembership`, `src/lib/organization-guard.js`) como
a união de duas fontes: `organization_members.manual_features` (concedido na
mão, ex. venda por fora do Stripe) e `plans.features` (o que o plano da
assinatura libera). Nenhuma rota deve checar `role` para decidir uma
permissão de produto — `role` é estrutural (quem administra o tenant),
`features` é o que o plano/concessão libera.

### Limites numéricos de plano

Mesmo padrão de `can()`, para teto numérico: `getLimit`/`withinLimit`
(`src/lib/limits.js`) leem `plans.limits` (jsonb, chave arbitrária → cap;
chave ausente ou `null` = ilimitado). O recurso em si (`"exampleItems"` no
template, em `GET /api/example/limited`) é decidido pelo comprador — o
template só entrega o mecanismo.

### Planos e billing

Planos são gerenciados em `/admin/plans` (ou via seed, `src/db/seed-plans.js`)
— preço em centavos, intervalo, trial, features e limites. Trocar o preço de
um plano existente cria um novo Price no Stripe e arquiva o antigo (Price é
imutável lá); quem já assina o Price antigo continua nele. `src/lib/plans.js`
concentra essa lógica.

### Navegação (sidebar)

`navItems`/`accountItems` em `src/components/app-sidebar.jsx` são código, não
config — carregam ícone e estado, então uma tela nova de produto entra ali
diretamente.

## Deploy

Env vars obrigatórias, fluxo de migration em produção e o estado atual de
cron/storage estão em **[docs/DEPLOY.md](docs/DEPLOY.md)**.

## Estado do projeto

Este é um template em constante melhoria, `ROADMAP.md` lista
o que está pronto por fase e o que está planejado. Melhorias incrementais fora
do escopo de entrega do template (rate limiting, headers de segurança,
storage, cron) estão em [ENHANCEMENTS.md](ENHANCEMENTS.md).
