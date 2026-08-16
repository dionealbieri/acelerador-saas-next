# Guia de deploy

Este guia cobre o que é necessário para colocar o template no ar: variáveis
de ambiente obrigatórias, como aplicar o schema do banco, e o estado atual de
cron/storage. Para setup local e customização, ver [README.md](../README.md).

## Plataforma-alvo

Nada no código amarra o template a um provedor específico — qualquer host
Node 24 com acesso a um Postgres serve. Dito isso, o design da conexão de
banco (`DATABASE_URL` pooled + `DATABASE_URL_UNPOOLED` direto, ver abaixo) foi
pensado especificamente para **funções serverless** (Vercel é o alvo natural,
mas o mesmo vale para qualquer runtime equivalente): muitas instâncias
concorrentes de função abrem conexão ao mesmo tempo, e só uma conexão em
pooling (pgbouncer/transaction pooling) aguenta isso sem esgotar o backend do
Postgres. Provedores testados/mencionados no código: Vercel Postgres, Neon,
Supabase — qualquer um que ofereça as duas strings (pooled e direta) serve.

## Variáveis de ambiente obrigatórias

Todo o conjunto está documentado com comentários em `.env.example`; a tabela
abaixo resume o que é **obrigatório** para a aplicação funcionar em produção.

| Variável                                                | Obrigatória?                    | Para quê                                                                                                                        |
| ------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                          | Sim                             | Conexão de runtime (pooled) — usada em toda query da aplicação                                                                  |
| `DATABASE_URL_UNPOOLED`                                 | Sim, só para migration          | Conexão direta, usada por `drizzle-kit migrate` (DDL não funciona bem sob pgbouncer transaction pooling)                        |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_FROM` | Sim                             | Sem isso, confirmação de cadastro, código de login, reset de senha e convites não saem — o fluxo de auth para no primeiro email |
| `SMTP_USER` / `SMTP_PASS`                               | Depende do provedor SMTP        | Omitidas quando o servidor SMTP não exige autenticação                                                                          |
| `AUTH_SECRET`                                           | Sim                             | Assina o cookie de sessão (HMAC). **Gerar um valor aleatório novo por ambiente** — nunca reusar o de dev/staging em produção    |
| `APP_URL`                                               | Sim                             | Base para montar os links enviados por email (confirmação, reset, convite) — precisa ser a URL pública real                     |
| `ADMIN_EMAIL`                                           | Sim, uma vez                    | Lida só por `npm run db:seed` para promover/criar o primeiro admin — não é lida em runtime pela aplicação                       |
| `ADMIN_PASSWORD` / `ADMIN_NAME`                         | Opcionais                       | Senha gerada e impressa uma vez se omitida; nome cai para "Admin"                                                               |
| `STRIPE_SECRET_KEY`                                     | Condicional                     | Necessária se existir qualquer plano pago, para checkout/portal, e para `db:seed:plans`                                         |
| `STRIPE_WEBHOOK_SECRET`                                 | Condicional (junto da anterior) | Verifica a assinatura de `POST /api/webhooks/stripe` — vem do endpoint configurado no dashboard do Stripe                       |

**Importante:** hoje não existe validação de env vars no boot da aplicação
(é um item de melhoria incremental — ver [ENHANCEMENTS.md](../ENHANCEMENTS.md),
ainda não implementado) — uma variável faltando não derruba o deploy, ela
falha no primeiro uso real (ex.:
`SMTP_HOST` vazio quebra o primeiro signup com um erro de conexão SMTP, não
antes). Depois de qualquer deploy novo, rode o fluxo de signup completo uma
vez para confirmar que as variáveis estão corretas — não confie só no build
ter passado.

## Banco de dados e migration

O schema é versionado em `src/db/migrations/` (gerado com `npm run
db:generate` — ver decisão "Banco de dados" em `FUNDAMENTOS.md` e a Fase 8 do
`ROADMAP.md`). Em produção, aplicar com:

```bash
npm run db:migrate
```

rodando contra `DATABASE_URL_UNPOOLED`. Isso deve acontecer **antes** da nova
versão da aplicação começar a atender tráfego — como parte do passo de build
ou de um hook de deploy do provedor escolhido, não como algo disparado à mão
depois do ar.

**Banco novo (nunca teve schema aplicado):** `db:migrate` cria as 8 tabelas do
zero — esse caminho foi testado (aplicado do zero num banco vazio antes da
migration inicial ser commitada).

**Atenção a um ambiente que já teve o schema aplicado por `db:push`** (por
exemplo, um staging herdado de antes da Fase 8, ou o próprio banco de dev):
ele não tem a tabela de bookkeeping `drizzle.__drizzle_migrations`, que é como
o Drizzle sabe o que já rodou. Apontar `db:migrate` para um banco assim falha
com `relation "..." already exists`, porque ele tenta recriar tabelas que já
existem. Um banco de **produção genuinamente novo** não tem esse problema —
ele nunca rodou `db:push`. Se for migrar um ambiente existente para o fluxo
de `db:migrate`, resolva isso antes: ou recrie o banco do zero (se for
descartável), ou marque a migration inicial como já aplicada à mão (inserir a
entrada correspondente em `drizzle.__drizzle_migrations` — o template não
inclui um script pronto para isso, porque nenhum ambiente compartilhado
dependia do schema antes da Fase 8).

Depois da migration aplicada, rode uma vez:

```bash
npm run db:seed        # cria/promove o primeiro admin (ADMIN_EMAIL)
npm run db:seed:plans  # opcional — cria os planos padrão free/premium
```

## Stripe em produção

Se o produto tiver algum plano pago:

1. Trocar `STRIPE_SECRET_KEY` de test mode (`sk_test_...`) para live
   (`sk_live_...`).
2. Registrar o endpoint `https://<seu-domínio>/api/webhooks/stripe` no
   dashboard do Stripe (Developers → Webhooks), escutando pelo menos
   `checkout.session.completed`, `customer.subscription.updated`,
   `customer.subscription.deleted` e `invoice.payment_failed` — são os quatro
   eventos que `src/lib/billing.js` trata hoje.
3. Copiar o signing secret gerado por esse endpoint para
   `STRIPE_WEBHOOK_SECRET` — é diferente do valor usado em dev com `stripe
listen`.
4. Rodar `npm run db:seed:plans` (ou recriar os planos pagos via
   `/admin/plans`) apontando para a conta live — Products/Prices de test mode
   não existem no ambiente live, são contas separadas no Stripe.

Se todos os planos forem gratuitos ou concedidos na mão (`manual_features`,
ver README), `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET` não são necessárias.

## Agendador de cron

**Ainda não implementado** — ver "Workers / assincronismo (cron)" em
[ENHANCEMENTS.md](../ENHANCEMENTS.md). Hoje nada roda fora do ciclo de uma
requisição HTTP: não existem rotas `/api/cron/*`. O desenho sugerido lá
(rotas protegidas por secret, chamadas por um agendador externo como Vercel
Cron) cobriria limpeza de tokens/convites expirados, régua de retentativa de
billing e envio de email resiliente. Não há nada a provisionar neste tópico
ainda — esta seção volta a ser escrita se/quando isso for implementado.

## Storage / uploads

**Ainda não implementado** — ver "Storage & uploads" em
[ENHANCEMENTS.md](../ENHANCEMENTS.md). Não existe avatar de usuário, logo de
organização, nem helper de storage no código hoje. O desenho sugerido lá é
uma abstração fina sobre S3-compatível (S3, R2, MinIO), configurada por env
var, com upload direto do browser via URL assinada. Não há nada a
provisionar neste tópico ainda.

## Segurança — antes de expor publicamente

Dois itens de [ENHANCEMENTS.md](../ENHANCEMENTS.md) ainda não implementados
valem leitura antes de um deploy exposto sem restrição de acesso:

- **Observabilidade & segurança** — headers de segurança padrão, error
  tracking e a validação de env no boot mencionada acima.
- **Rate limiting.** O login por código de 6 dígitos não tem limite por
  IP/identificador hoje: existe um limite de tentativas por token (Fase 4.5
  do `ROADMAP.md`), mas nada impede pedir códigos novos em loop.

## Checklist

- [ ] Variáveis obrigatórias configuradas (tabela acima), `AUTH_SECRET` gerado
      novo para este ambiente
- [ ] `npm run db:migrate` rodado contra `DATABASE_URL_UNPOOLED` do ambiente
      de produção
- [ ] `npm run db:seed` rodado uma vez (primeiro admin existe)
- [ ] SMTP real configurado — testado rodando o fluxo de signup completo até
      o email chegar
- [ ] Se houver plano pago: Stripe em modo live, webhook registrado,
      `STRIPE_WEBHOOK_SECRET` do endpoint real
- [ ] `npm run build` passa localmente antes do deploy
- [ ] Cron e storage: nada a fazer ainda (melhorias incrementais, ver acima)
- [ ] Rate limiting: considerar antes de expor o deploy sem restrição de
      acesso (ver [ENHANCEMENTS.md](../ENHANCEMENTS.md))
