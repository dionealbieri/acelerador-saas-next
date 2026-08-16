Roadmap — Acelerador SaaS Template

Fundação para um template de SaaS reutilizável: ponto de partida para novos projetos internos e produto a ser vendido no mercado.

Decisões arquiteturais fixadas

Estas decisões já foram tomadas e não devem ser reabertas sem justificativa forte — servem de contexto para qualquer trabalho futuro no repo.

Linguagem: JavaScript (não TypeScript)

Escolhido para manter a base simples e acelerar a entrada de novos devs/compradores do template.

Mitigação: a rede de segurança que o TypeScript daria em tempo de compilação é substituída por uma suíte de testes automatizados end-to-end (E2E), cobrindo os fluxos críticos (auth, autorização, billing). Todo fluxo novo relevante precisa ganhar cobertura E2E antes de ser considerado "pronto".

Sem testes unitários. A estratégia de testes deste projeto é exclusivamente E2E — não escrevemos testes unitários. Cobertura vem de exercitar os fluxos reais de ponta a ponta, não de testar funções isoladas.

Definição de E2E neste projeto: chamadas HTTP reais contra as rotas da API (via supertest ou fetch contra um servidor de pé) validando o retorno — não automação de navegador/UI. Ferramenta: Jest. Nada de mock dos handlers/DB internamente; o teste precisa bater na rota de verdade.

Desenvolvimento orientado a testes (E2E-first)

A partir da Fase 3, o fluxo de trabalho é: escrever o teste E2E do fluxo antes de implementar a funcionalidade. O teste nasce falhando (rota/comportamento ainda não existe — "red") e a funcionalidade é construída até o teste passar ("green"). Isso vale para toda fase com fluxo de API novo daqui em diante; cada checklist de fase abaixo lista os testes E2E primeiro, como a definição do que "pronto" significa, seguido do trabalho de implementação que os satisfaz.

Por quê: com a rede de segurança sendo só E2E (sem TypeScript, sem testes unitários — ver decisão acima), escrever o teste primeiro obriga a pensar no contrato da rota (payload, status, efeitos colaterais como email enviado) antes de começar a implementar, em vez de testar de forma reativa depois que a implementação já ditou o formato.

Definição de pronto: API + E2E + tela, na mesma fase

Uma fase só fecha quando a funcionalidade está usável na interface, não quando a rota responde. A Fase 4 mostrou o custo de separar as duas coisas: entregou sete rotas de organização e empurrou três itens de UI para a Fase 6 — entre eles /invitations/accept, que já é o destino de um link em email que o sistema envia hoje. Funcionalidade sem tela é dívida que ninguém consegue usar nem demonstrar, e que some do radar porque a fase aparece como concluída.

Isso pesa dobrado aqui, porque o repositório é também um produto a ser vendido: ninguém compra POST /api/organizations/:id/invitations — compram a tela de convite funcionando. Por isso a Fase 6 deixa de ser uma fase sequencial e vira este critério; o que continua listado lá é o que é de fato design system (tema, componentes), não backlog de telas.

Router: Pages Router (não App Router)

O template continua no Pages Router (src/pages/) — é a estrutura já usada em todo o projeto (_app.js, pages/index.js, pages/api/_) e evita migrar para o modelo mental de Server Components do App Router sem um ganho concreto para este template. Alinhado com a filosofia de manter a base simples (ver decisão de linguagem acima). Rotas de API seguem em src/pages/api/_.js.

Banco de dados: PostgreSQL + Drizzle

PostgreSQL como banco relacional (suporte amplo em qualquer provedor de hospedagem, adequado para o modelo multi-tenant da Fase 4+). Drizzle como ORM, em vez de Prisma: schema e queries em JS puro (sem etapa de codegen/client gerado, sem exigir TypeScript), API próxima de SQL que dá controle direto sobre migrations — alinhado com a decisão de não usar TypeScript e manter a base simples.

Postgres local via Docker Compose. Ambiente de dev/E2E sobe Postgres com docker-compose — sem Dockerfile da aplicação, só o banco (a app continua rodando direto via next dev/Node). Mantém o ambiente local reprodutível sem depender de instalação nativa do Postgres na máquina do dev.

Infra de conexão e migrations (adiantada para a Fase 2, Infra de Banco de Dados & Docker, antes mesmo da infra de email) já está pronta. A convenção de fixtures/seed de dados para os testes E2E e a modelagem da primeira entidade real (users, mais verification_tokens) foram fechadas na Fase 3 (Autenticação & Autorização): helpers em e2e/helpers/ — db.js (resetDb/createUser/closeDb, batendo direto no Postgres via Drizzle pra popular estado rápido, sem passar pela API, mais findUserByEmail/findVerificationTokens pra afirmar contrato que rota nenhuma expõe — os timestamps de bookkeeping; o que a rota devolve continua sendo afirmado na resposta HTTP), mail.js (poll na API REST do Maildev pra extrair o conteúdo de emails capturados) e cookies.js (extrai o cookie de sessão do Set-Cookie).

Migrations só no fim do MVP — até a Fase 8. O schema foi aplicado ao banco local via npm run db:push (drizzle-kit push, o equivalente do prisma db push), sem migration gerada/commitada (db:generate/db:migrate), durante toda a construção das Fases 3 a 7. Não foi pendência esquecida, foi decisão: enquanto as tabelas ainda mudavam a cada fase (billing, audit log, admin, uploads), cada ajuste de coluna custaria mais uma migration para revisar, versionar e reverter — e nenhuma delas serviria para o comprador, que parte do schema final e não replica a história de como se chegou nele. db:push manteve barata a mudança de schema, que é o que uma base em construção precisa.

O preço era conhecido e aceito: enquanto isso não existia caminho de deploy suportado (db:push contra banco de produção não é opção) e nenhum ambiente compartilhado podia depender do schema. A primeira migration (`src/db/migrations/0000_spooky_the_santerians.sql`) foi gerada de uma vez, com o formato das 8 tabelas estabilizado, como item da Fase 8 — antes de qualquer entrega a terceiro. O CI trocou o passo `db:push` por `db:migrate` (`.github/workflows/ci.yml`) no mesmo commit: o container do Postgres do CI nasce vazio a cada run, então rodar `db:migrate` ali também passou a validar que a migration aplica limpa, não só manter o schema em dia. Dev local segue em `db:push` por velocidade de iteração — os dois convivem porque um banco de dev já montado via push não tem a tabela de bookkeeping (`__drizzle_migrations`) que o `db:migrate` usa para saber o que já rodou; rodar migrate contra ele do zero falharia com "relation already exists". Isso não é um problema hoje — nenhum ambiente compartilhado depende disso ainda — mas é o que o guia de deploy (próximo item da Fase 8) precisa cobrir para quando existir um banco de produção real por trás de um schema que já tinha sido criado por outro caminho.

Toda tabela carrega created_at e updated_at. created_at responde "quando esta linha apareceu"; updated_at responde "o que eu tenho em mãos ainda é a versão atual" — a pergunta que realmente se faz de uma linha que muda depois de criada (confirmação de conta hoje; edição de perfil, billing e sincronização incremental depois). Sem a coluna não há como ordenar duas versões da mesma linha, invalidar cache ou fazer sync incremental, e a informação é irrecuperável depois: coluna adicionada mais tarde nasce cega em toda linha preexistente. Por isso entrou já em users e em verification_tokens, mesmo o segundo sendo tabela de vida curta — a convenção só funciona se não tiver exceção.

O bump vem do $onUpdate do Drizzle (helper updatedAt() no topo de src/db/schema.js, compartilhado pelas duas tabelas), não de trigger no Postgres. Isso significa que a aplicação é a única escritora que mantém a coluna honesta: um UPDATE na mão via psql ou por ferramenta de admin externa não bumpa nada. É trade deliberado — alterar dado direto no banco não é caminho suportado no template, e um trigger exigiria SQL custom versionado à mão numa base que ainda nem gerou a primeira migration. Se um dia houver escritor legítimo fora da app (job em outra linguagem, ETL), a decisão precisa ser revista para trigger.

Tanto o default quanto o bump leem o relógio da transação no Postgres — defaultNow() no insert e a função now() (via template tag sql) no update, não o new Date() do Node. Duas razões: uma linha nunca atualizada lêupdated_at === created_at exatamente, o que distingue "nunca mudou" de "mudou logo depois de criar"; e não existe skew entre o relógio do host da app e o do banco entrando na comparação. É o que o teste de insert afirma como igualdade, e não como "não-nulo".

E2E roda em série (maxWorkers: 1). Os testes E2E batem contra uma única instância real de Postgres/Maildev/next dev compartilhada entre todos os arquivos de teste — um resetDb() (TRUNCATE) de um arquivo rodando em paralelo com o fluxo de outro corrompe o estado do outro. jest.config.js força execução serial das suítes por causa disso.

Teste que espera email precisa de timeout explícito. O default de 5s do Jest é exatamente a janela de polling do waitForEmail (e2e/helpers/mail.js), então quando nenhum email chega o Jest mata o teste antes do helper reportar, e a falha vira um timeout genérico em vez de No email arrived for .... Testes que dependem de email passam um timeout maior como terceiro argumento do it(...) — ver EMAIL_TEST_TIMEOUT_MS em e2e/auth/email-normalization.test.js.

Autenticação: implementação própria (sem Auth.js/Clerk)

Decisão fechada na Fase 3, revista durante a implementação (a ideia original era avaliar Auth.js vs Clerk — ver "Decisões em aberto" no histórico): nenhuma biblioteca de auth, rotas próprias em src/pages/api/auth/*. Alinhado com o padrão do resto do projeto (Drizzle em vez de Prisma, coluna features em vez de serviço de flag, SMTP próprio em vez de provider de email) e com a definição de E2E do projeto — contrato JSON direto, sem a dança de CSRF/redirect que bibliotecas de auth costumam exigir.

Dois métodos de login implementados:

Email + senha (POST /api/auth/signup, POST /api/auth/login) — hash da senha via bcryptjs (src/lib/password.js).

Magic code de 6 dígitos por email (POST /api/auth/otp/request + POST /api/auth/otp/verify) — token opaco hasheado (src/lib/tokens.js), reaproveitando a mesma tabela verification_tokens usada pelo token de confirmação de cadastro.

Sessão é um cookie assinado stateless (HMAC-SHA256 com o segredo AUTH_SECRET, src/lib/session.js) — sem tabela sessions no banco.

Login social (OAuth), cogitado na decisão original da fase, ainda não foi implementado (ver checklist da Fase 3). Quando entrar, mantém a mesma decisão: na mão, sem biblioteca.

Proteção de rota: getServerSideProps, não middleware. O Next 16 renomeou/depreciou middleware.js para proxy.js; o middleware.js antigo continua rodando em Edge runtime (sem node:crypto), e src/lib/session.js depende de createHmac/timingSafeEqual do Node. Por isso toda página protegida faz a checagem no próprio getServerSideProps, via o helper requireUser(req) (src/lib/auth-guard.js) — padrão a ser reaproveitado por qualquer página protegida futura (billing, configurações). src/pages/index.js é a primeira a usar isso: sem sessão válida, redireciona pra /login.

Logout é best-effort, não revogação. Como a sessão é stateless (sem tabela sessions), POST /api/auth/logout (src/pages/api/auth/logout.js) só instrui o browser a descartar o cookie (Max-Age=0) — não invalida um token já emitido se ele for reusado diretamente contra a API antes do TTL de 7 dias expirar. Trade-off aceito junto com a decisão de sessão stateless acima; o teste E2E cobre o contrato honesto (o Set-Cookie de limpeza), não uma invalidação que a arquitetura não garante.

Email como identidade: forma canônica (trim + lowercase)

Decisão fechada na Fase 3, depois que os fluxos de auth já existiam. Todo endereço de email passa por um ponto único de normalização — normalizeEmail() em src/lib/email.js, que aplica trim() + toLowerCase() — antes de chegar ao banco e em todo lookup.

Por quê: users.email é uma coluna text sob índice unique btree, que é case-sensitive. Sem forma canônica na escrita, Test@example.com e test@example.com são duas contas para a mesma caixa postal (o domínio é case-insensitive por RFC 5321 e todo provedor relevante trata o local part assim também). E como os lookups são por igualdade exata, quem se cadastrava numa caixa e entrava em outra recebia um 401 indistinguível de senha errada — no fluxo de magic code era pior ainda: /api/auth/otp/request responde 200 mesmo quando não encontra o usuário (para não vazar quais emails existem), então o usuário ficava esperando um código que nunca foi enviado.

Aplicado nas quatro rotas que tocam users.email: signup, login, otp/request e otp/verify. O padrão é desestruturar o valor cru como rawEmail e rebindar email já canônico logo após o guard de campo obrigatório — assim o resto do handler não muda e não sobra caminho onde o valor cru possa ser usado por engano. confirm.js fica de fora porque resolve por token, sem consultar email.

No frontend, o emailSchema (src/lib/schemas/auth.js) normaliza antes de validar — z.string().trim().toLowerCase().pipe(z.email(...)), não z.email() direto. O z.email() sozinho rejeita um " user@example.com " colado como malformado, o que barraria o endereço no formulário antes de a API ver qualquer coisa. Como o zodResolver entrega ao onSubmit o valor já transformado, os formulários passam a enviar o endereço canônico — a normalização do servidor continua sendo a garantia, não uma otimização.

Sem citext e sem índice funcional sobre lower(email). Como toda escrita passa pelo ponto único, os valores armazenados já são canônicos e o unique() simples garante a unicidade e serve os lookups por igualdade exata. Um índice funcional seria redundante, custaria escrita a cada insert e não atenderia as consultas por email sem reescrevê-las com lower(); citext exigiria extensão no Postgres, que nem todo provedor gerenciado oferece. O que se perde é defesa em profundidade contra uma rota futura que escreva sem normalizar — se isso acontecer, reavaliar. createUser em e2e/helpers/db.js insere cru de propósito: é a válvula de escape de fixture, e os testes passam endereços já canônicos para ela.

Autorização: coluna features no usuário (não feature-flag-as-a-service)

Decisão fechada na Fase 3: autorização é resolvida com uma coluna features (array) na tabela users, com entradas no formato action:resource (ex.: read:billing, write:organization) — não um sistema separado de entidades Flag/Permission, nem serviço externo (GrowthBook/Unleash/LaunchDarkly foram cogitados e descartados). Checagem via um helper único no server, can(user, "action:resource"), em vez de ifs de permissão espalhados pelo código.

Isso ainda cobre o motivo original de existir uma camada de autorização própria — ligar/desligar o que um usuário pode ver ou fazer sem deploy, e servir de base para diferenciação de planos no billing (ex.: write:billing só para quem está em plano pago) — só que com a estrutura mais simples possível: uma coluna, não uma tabela de flags. Mantém a base alinhada com a filosofia de simplicidade das outras decisões (linguagem, ORM).

Revisto na Fase 4: a coluna saiu de users e passou para organization_members — a permissão é do vínculo, não da pessoa (ver "Multi-tenancy" abaixo). O helper can() não mudou de assinatura, só passou a receber a membership da organização ativa em vez do usuário.

Multi-tenancy: organizações

Decisão fechada na Fase 4, antes de escrever os testes. O tenant é a organização: um usuário/email pode pertencer a várias, e o dono convida e gerencia membros dentro da sua.

Toda conta nasce com uma organização, criada no signup, na mesma transação do insert do usuário. É a invariante que sustenta o resto do modelo — uma rota escopada pode assumir que existe tenant, uma segunda organização é só mais uma membership, e convidar alguém vira inserir uma linha em vez de bootstrapar um tenant. Criar só na confirmação de email deixaria uma janela em que o usuário está logado (login por magic code) sem organização nenhuma. O nome default sai do catálogo de mensagens via getTranslator(), não de literal na rota; o slug não pode ser um slugify puro do nome, porque dois emails com o mesmo local part (joao@a.com, joao@b.com) geram o mesmo nome.

Três tabelas: organizations (identidade do tenant), organization_members (vínculo usuário↔organização, com role e features, unique em (organization_id, user_id)) e organization_invitations (convite pendente: email canônico, papel, hash do token, validade). O dono vive como role: "owner" na membership, não como coluna owner_id em organizations — assim transferir posse ou ter dois donos não exige mudar schema. O convite ganhou tabela própria em vez de reusar verification_tokens porque precisa de email + organização + papel, que aquela tabela não modela; o mecanismo do token (generateToken/hashToken, hash na coluna) é o mesmo.

role e features respondem perguntas diferentes. role (owner/admin/member) é estrutural: quem administra o tenant — convidar e remover membro é checado por ele. features é o que o plano libera (Fase 5), agora por organização. Sem essa separação, a permissão de convidar dependeria da configuração de billing, e uma organização em plano gratuito ficaria sem ninguém capaz de administrá-la.

Organização ativa: cookie active_org separado, não assinado. O cookie de sessão continua sendo userId.expiresAt.sig, intocado — nenhum fluxo de auth precisou mudar. O active_org carrega só uma preferência: a autoridade sobre o que o usuário enxerga é a linha de membership, reconferida a cada request. Por isso o cookie forjado (ou apontando para organização de que o usuário deixou de ser membro) não dá acesso — degrada para a organização default do próprio usuário, a membership mais antiga. Guardar o orgId dentro do cookie assinado dispensaria o lookup, mas deixaria um membro removido com um cookie que afirma a organização até o TTL de 7 dias.

Recurso de organização alheia responde 404, não 403 — quem não é membro não deve conseguir distinguir uma organização que existe de uma que não existe.

Aceitar convite exige sessão. Um email convidado sem conta faz o signup normal (que cria a organização dele) e só então aceita. O convite não vira um segundo caminho de criação de conta, e o fluxo de signup/confirmação já testado continua sendo o único. O token é escopado ao endereço convidado: encaminhar o email não transfere o convite.

Email via SMTP

Envio de emails (verificação, magic link, convites, recibos de billing, notificações) via SMTP configurável (Nodemailer), não uma API proprietária de provedor — o template funciona com qualquer SMTP (Gmail, SES, Mailgun, Postmark, servidor próprio) só trocando as env vars.

Templates: texto puro por padrão. Emails são enviados como text/plain por padrão; HTML é suportado como opção quando um email específico precisar (ex: recibo de billing), mas não é o caminho padrão. Sem dependência de motor de template (React Email, MJML) nesta fase — mantém simples, alinhado com a filosofia geral do projeto.

Lint & Formatação

Já configurado: .prettierrc.json, .editorconfig, .vscode/settings.json, eslint.config.mjs (ESLint + eslint-config-next, já que o next lint foi removido no Next.js 16) — ver CLAUDE.md. Rodando em CI (.github/workflows/ci.yml): format:check, lint e build. Todo código novo segue esse padrão.

UI: shadcn/ui + Tailwind (tema via CSS variables)

Biblioteca padrão de componentes e gráficos é shadcn/ui (components.json na raiz, componentes em src/components/ui), com Recharts para gráficos (src/components/ui/chart.jsx). Não é um pacote instalado — os componentes são copiados pro repo via npx shadcn@latest add <componente> e viram código nosso, editável.

Tema 100% via CSS variables (src/styles/globals.css), base color zinc, com dark mode por classe (next-themes, ver src/components/theme-provider.jsx e src/components/mode-toggle.jsx) em vez de só prefers-color-scheme — isso é o que permite trocar cor/tema em runtime (ex: por organização) sem tocar em componente nenhum, só sobrescrevendo as variáveis (--primary, --background, etc). A tela real de customização de tema pelo owner do SaaS (persistência por organização) fica para quando existir multi-tenancy — ver Fase 4 e Fase 6.

Componentes gerados em JS puro (tsx: false no components.json), consistente com a decisão de não usar TypeScript.

Formulários: react-hook-form + zod. Adotado na Fase 3 como padrão para todo formulário do template, não só auth — o componente form do shadcn (src/components/ui/form.jsx) por cima de react-hook-form, validação via schemas Zod. As regras reaproveitadas entre telas ficam em src/lib/schemas/ (ex.: src/lib/schemas/auth.js — emailSchema/passwordSchema usados por login e signup; o emailSchema normaliza o endereço antes de validar, ver decisão "Email como identidade" acima); o restante do schema fica colocado perto de cada formulário. Evita reinventar validação controlada a cada tela nova nas Fases 4/5 (convites, billing, configurações).

Identidade do produto centralizada + i18n (pt-BR como padrão)

Duas decisões que andam juntas, porque atacam o mesmo problema: nenhuma string visível fica hardcoded em componente ou rota. Escopo definido, implementação na Fase 3.5.

Config do produto (src/config/site.js). Fonte única do que muda quando alguém clona o template: nome, nome curto, descrição, URL pública, logo/favicon/OG, emails de contato, links legais e os prazos de token (CONFIRMATION_TOKEN_TTL_MS, OTP_TTL_MS, hoje constantes soltas dentro de signup.js e otp/request.js). Hoje o nome "Acelerador SaaS" está escrito literalmente em dois arquivos (src/components/app-sidebar.jsx, src/components/auth-layout.jsx) e não existe <title>/<meta description> em lugar nenhum — não há uma única importação de next/head no projeto.

A fronteira com env var: config é o que muda por produto (versionado, vai pro bundle do cliente sem problema); env var é o que muda por ambiente (APP_URL, SMTP__, DATABASE_URL_, AUTH_SECRET — segredos e infra, continuam onde estão). Valor de ambiente que a UI precisa enxergar passa por NEXT_PUBLIC_, nunca por leitura direta de process.env no client.

Fora do escopo do config: os identificadores de infra (acelerador_saas, acelerador-saas-nextjs em package.json, docker-compose.yml, .env.example, CI) — isso é rename de repositório, feito uma vez no fork, não configuração de runtime. E os navItems da sidebar continuam no componente: carregam componentes de ícone e flags de estado, são código.

i18n desde o começo, não adaptado depois. O template nasce bilíngue por estrutura mesmo entregando só pt-BR de conteúdo no início — retrofitar i18n depois de duas fases de telas (Fase 4/5: convites, billing, configurações) custa muito mais do que já nascer com o catálogo no lugar. defaultLocale: "pt-BR", en como segundo locale.

O roteamento por locale nativo do Pages Router continua disponível nesta versão do Next (i18n em next.config.mjs — ver node_modules/next/dist/docs/02-pages/02-guides/internationalization.md; é o App Router que não tem o equivalente). Ele resolve só rota e detecção de locale, e é explicitamente complementar a uma biblioteca de mensagens — a escolha dessa biblioteca está em "Decisões em aberto".

Cobertura inclui a copy dos emails, não só a UI: hoje signup.js e otp/request.js mandam assunto e corpo em inglês, contradizendo o lang="pt-BR" do _document.js e a UI em português. E os textos que citam prazo ("expires in 24 hours") passam a derivar do TTL do config, em vez de repetir o número na mão.

Detalhe que facilita a migração: a suíte E2E atual não depende de nenhuma string traduzível — e2e/helpers/mail.js extrai token e código OTP por regex, e os testes afirmam status HTTP e campos estruturais, nunca mensagem de erro. Traduzir a copy não quebra a suíte existente.

Sem landing page — / é a área autenticada

Este template não tem página de marketing. A rota / é a raiz da área logada do sistema — renderiza o dashboard (src/pages/index.js + src/components/dashboard-layout.jsx), mas o dono do projeto que usar o template pode trocar o que vive ali. O gate de autenticação da Fase 3 já protege essa raiz de verdade (getServerSideProps + requireUser, ver decisão "Autenticação" acima) — sem sessão válida, redireciona pra /login, sem precisar de uma rota /dashboard separada.

Estrutura atual (só o esqueleto visual, sem dados reais):

AppSidebar (src/components/app-sidebar.jsx) — navegação lateral colapsável, com "Dashboard" ativo e "Billing"/"Configurações" como itens desabilitados (features das Fases 4/5, ainda não existem).

DashboardLayout (src/components/dashboard-layout.jsx) — layout reutilizável (sidebar + header com trigger) para qualquer página autenticada futura.

Conteúdo da home é só Skeleton (cards + área de gráfico) — placeholder até existir dado real para mostrar.
