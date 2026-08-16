# Enhancements

Melhorias incrementais, fora do escopo de entrega do template. Diferente das
fases numeradas em [ROADMAP.md](ROADMAP.md) — que descrevem o caminho até o
template ficar pronto para venda —, nenhum item aqui bloqueia outro nem tem
prazo: são sugestões de evolução que quem comprar o template pode implementar
quando (e se) o próprio produto precisar, na ordem que fizer sentido para o
caso de uso dele. Os quatro tópicos abaixo já foram fases do roadmap (6.5, 7,
7.5 e 9) e saíram de lá por isso — o raciocínio de por que cada melhoria
importa e o que ela cobre continua valendo como ponto de partida, só deixou
de ser pré-requisito da entrega do template.

## Workers / assincronismo (cron)

Hoje nada roda fora de uma requisição HTTP, e isso já dói: `sendEmail` é
chamado dentro do handler de signup (`src/pages/api/auth/signup.js`), então
SMTP lento é signup lento, e SMTP fora do ar é um 500 numa conta que **já foi
criada** — o usuário vê erro, a conta existe, e o email nunca sai.

Billing torna isso mais visível ainda: cobrança que falha se beneficia de
régua de retentativa, trial se beneficia de aviso antes de acabar, cartão
vencendo se beneficia de lembrete. Nada disso cabe bem num request síncrono.

Caminho sugerido, sem fila nem worker dedicado, na mesma linha das outras
decisões do template: rotas `/api/cron/*` protegidas por secret, disparadas
por um agendador externo (Vercel Cron ou equivalente). Fila só entraria se o
volume do produto justificar.

- [ ] E2E: rota de cron sem o secret responde 401; com o secret executa, e
      rodar duas vezes não duplica efeito
- [ ] Limpeza de `verification_tokens` e convites expirados
- [ ] Régua de billing (retentativa, fim de trial, cartão a vencer)
- [ ] Envio de email resiliente: signup não deveria falhar porque o SMTP
      falhou

## Observabilidade & segurança

- [ ] Headers de segurança padrão na resposta, com teste E2E validando
- [ ] Error tracking (Sentry ou similar) — não é fluxo de API, então fica
      fora do escopo de teste E2E que o resto do template segue (ver
      definição de E2E no `CLAUDE.md`)
- [ ] Validação de env vars no boot da aplicação — falha rápido no boot em
      vez de no primeiro uso da variável faltando (ver a ressalva equivalente
      em `docs/DEPLOY.md`, que hoje documenta esse comportamento como
      limitação conhecida)

## Storage & uploads

Avatar de usuário e logo/identidade da organização. É o que destrava a tela
de customização de tema por organização mencionada no `ROADMAP.md` (Fase 6)
— cor sai de CSS variable, mas logo é arquivo, então sem storage essa tela
não fecha.

Abstração sugerida: camada fina sobre S3-compatível (S3, R2, MinIO),
configurada por env var, no mesmo espírito do SMTP configurável do template —
não amarrar em provedor. Upload direto do browser via URL assinada, para não
passar o arquivo pelo servidor Next.

- [ ] E2E: URL assinada só é emitida para membro da organização; tipo e
      tamanho validados no servidor, não só no cliente
- [ ] Helper de storage + configuração por env var
- [ ] Avatar no perfil e logo na organização

## Rate limiting

Com um código de 6 dígitos como método de login, sem limite por
IP/identificador o atacante só precisa pedir códigos novos em loop — o
contador de tentativas por token (`ROADMAP.md`, Fase 4.5) encarece adivinhar
um código já emitido, mas não impede pedir infinitos códigos novos. Rate
limiting é o que fecha esse lado do volume.

Depende de uma decisão de infra em aberto — onde guardar o contador (Postgres
vs. Redis/Upstash). Foi o motivo de não ter entrado junto da Fase 4.5:
misturar as duas teria feito a correção mais urgente daquela fase (o beco sem
saída da confirmação de conta) esperar pela mais cara.

- [ ] Fechar a decisão do backend de contador (Postgres vs Redis/Upstash)
- [ ] Helper único de rate limit, no mesmo padrão de `can()` e `sendEmail()`:
      um ponto de checagem, não contagem espalhada por rota
- [ ] Aplicar nas rotas sensíveis: `login`, `otp/request`, `otp/verify`,
      `signup`, `password/forgot`, `confirm/resend`, convites
- [ ] Resposta 429 com `Retry-After`, sem vazar se o email existe
- [ ] Se a decisão for Redis, documentar o serviço extra em `docs/DEPLOY.md`

**Testes E2E sugeridos**

- [ ] N tentativas erradas em `login`/`otp/verify` devolvem 429
- [ ] A janela expira: passado o intervalo, a mesma origem volta a ser aceita
- [ ] O limite é por identificador, não global — cliente limitado não
      derruba o acesso de outro
