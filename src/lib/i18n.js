import ptBR from "@/messages/pt-BR";
import { siteConfig } from "@/config/site";

// Implementação própria em vez de biblioteca (mesma linha das outras decisões
// do template: Drizzle em vez de Prisma, auth própria, SMTP direto). O que uma
// lib de i18n entrega além disto — plural, formatação de data/número — o
// `Intl` nativo já resolve quando for preciso, sem dependência nova.
//
// Registro de catálogos: o template acompanha só `pt-BR`; traduzir para outro
// idioma é passo do comprador (ver `src/messages/pt-BR.js`). Adicionar um
// locale aqui e no `next.config.mjs` é tudo que o runtime precisa.
const catalogs = {
  "pt-BR": ptBR,
};

export const defaultLocale = siteConfig.locale;

export const availableLocales = Object.keys(catalogs);

function reportMissing(locale, key) {
  if (process.env.NODE_ENV !== "production") {
    console.warn(`[i18n] chave ausente em "${locale}": ${key}`);
  }
}

// Devolve o texto cru (com os `{placeholders}` intactos) — quem precisa
// interpolar nó React em vez de string usa isto direto (ver `t.rich` em
// `src/hooks/use-translations.jsx`).
export function getMessage(locale, key) {
  const catalog = catalogs[locale] ?? catalogs[defaultLocale];
  const message = key
    .split(".")
    .reduce((node, part) => (node == null ? node : node[part]), catalog);

  if (typeof message !== "string") {
    reportMissing(locale, key);
    // A chave em si é o fallback: aparece na tela em vez de quebrar a
    // renderização, e é auto-explicativa em bug report/screenshot.
    return key;
  }

  return message;
}

export function interpolate(template, vars) {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    name in vars ? String(vars[name]) : match
  );
}

export function translate(locale, key, vars) {
  return interpolate(getMessage(locale, key), vars);
}

// Tradutor pré-preso a um locale, para uso fora de componente — hoje só as
// rotas que mandam email.
//
// O locale é fixo no padrão porque email sai fora do ciclo de request do
// browser: não há `Accept-Language` no momento do envio. Com um segundo
// idioma no ar, a origem passa a ser a preferência salva do usuário (coluna
// em `users`) — ver ROADMAP.md, Fase 3.5.
export function getTranslator(locale = defaultLocale) {
  return (key, vars) => translate(locale, key, vars);
}
