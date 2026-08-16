// Identidade do produto — fonte única para quem clona o template.
//
// A fronteira com env var (ver ROADMAP.md, "Identidade do produto
// centralizada + i18n"): aqui fica o que muda **por produto** e é versionado
// junto do código; env var é o que muda **por ambiente** (`APP_URL`,
// `SMTP_*`, `DATABASE_URL*`, `AUTH_SECRET`). Este módulo é importado por
// componentes de UI, então não pode ler `process.env` — no Pages Router só
// variáveis `NEXT_PUBLIC_*` chegam ao bundle do cliente.
export const siteConfig = {
  name: "Acelerador SaaS",
  // Usado onde não cabe o nome completo (manifest, sidebar colapsada).
  shortName: "Acelerador SaaS",
  tagline: "Template de SaaS pronto para produção",
  description:
    "Template de SaaS em Next.js com autenticação, banco de dados, emails e billing prontos para produção.",

  // URL pública canônica do produto, usada para montar URLs absolutas de
  // metadata (Open Graph). Não confundir com a env `APP_URL`, que é o
  // endereço **deste ambiente** e é o que os links de email usam.
  url: "https://acelerador-saas.lual.io",

  // Idioma padrão. Alimenta o `lang` do documento; quando o i18n entrar
  // (Fase 3.5) passa a ser o `defaultLocale` do roteamento.
  locale: "pt-BR",

  // O arquivo é 256x256; o tamanho de exibição é decisão de layout e fica
  // em cada componente.
  logo: {
    src: "/logo.png",
    alt: "Acelerador SaaS",
  },

  // Imagem de compartilhamento (Open Graph/Twitter). Hoje reaproveita o
  // logo — o ideal é um asset dedicado de 1200x630.
  ogImage: "/logo.png",

  // Cor da barra do navegador em mobile. Espelha `--background` de
  // `src/styles/globals.css` (zinc): branco no claro, zinc-950 no escuro.
  themeColor: {
    light: "#ffffff",
    dark: "#09090b",
  },

  // Endereço que aparece para o usuário como canal de suporte. O endereço
  // remetente dos emails continua vindo de `SMTP_FROM` (varia por
  // ambiente); daqui sai só o nome de exibição.
  contact: {
    supportEmail: "suporte@acelerador-saas.lual.io",
    emailFromName: "Acelerador SaaS",
  },

  // Ainda sem página correspondente — preencher ao publicar os documentos.
  legal: {
    termsUrl: null,
    privacyUrl: null,
  },
};

// Título da aba. Sem argumento devolve o título raiz (home, 404, fallback);
// com argumento aplica o template "Página · Produto".
export function pageTitle(title) {
  if (!title) return `${siteConfig.name} — ${siteConfig.tagline}`;
  return `${title} · ${siteConfig.name}`;
}

// URL absoluta a partir de um caminho do `public/` — Open Graph não aceita
// caminho relativo.
export function absoluteUrl(path) {
  return new URL(path, siteConfig.url).toString();
}
