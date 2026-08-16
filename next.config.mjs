/** @type {import('next').NextConfig} */
const nextConfig = {
  /* config options here */
  reactCompiler: true,
  reactStrictMode: true,

  // Roteamento por locale nativo do Pages Router: é ele que popula
  // `router.locale`, de onde o `useTranslations` lê o idioma ativo.
  //
  // O template acompanha só `pt-BR`, então nenhuma URL ganha prefixo e nada
  // muda na navegação. Traduzir é passo do comprador: adicionar o locale
  // aqui, criar `src/messages/<locale>.js` e registrá-lo em `src/lib/i18n.js`
  // — a partir daí `/en/login` e afins passam a existir sozinhos.
  i18n: {
    locales: ["pt-BR"],
    defaultLocale: "pt-BR",
  },
};

export default nextConfig;
