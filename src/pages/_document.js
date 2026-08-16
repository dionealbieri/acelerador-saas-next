import { Html, Head, Main, NextScript } from "next/document";

import { siteConfig } from "@/config/site";

export default function Document() {
  return (
    <Html lang={siteConfig.locale} suppressHydrationWarning>
      {/* Só o que é igual em toda página e não muda em navegação
          client-side. Título/description/Open Graph ficam no `_app.js`. */}
      <Head>
        <link rel="icon" href={siteConfig.logo.src} />
        <link rel="apple-touch-icon" href={siteConfig.logo.src} />
        <meta
          name="theme-color"
          content={siteConfig.themeColor.light}
          media="(prefers-color-scheme: light)"
        />
        <meta
          name="theme-color"
          content={siteConfig.themeColor.dark}
          media="(prefers-color-scheme: dark)"
        />
      </Head>
      <body className="antialiased">
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
