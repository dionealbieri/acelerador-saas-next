import "@/styles/globals.css";

import Head from "next/head";
import { Geist, Geist_Mono } from "next/font/google";

import { ThemeProvider } from "@/components/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { absoluteUrl, pageTitle, siteConfig } from "@/config/site";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export default function App({ Component, pageProps }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <TooltipProvider>
        {/* Metadata padrão de toda página. Os layouts sobrescrevem `title` e
            `og:title` por página — `<title>` o Next já deduplica sozinho, as
            `meta` precisam da mesma `key` para isso. */}
        <Head>
          <title>{pageTitle()}</title>
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta
            name="description"
            content={siteConfig.description}
            key="description"
          />
          <meta property="og:type" content="website" key="og:type" />
          <meta
            property="og:site_name"
            content={siteConfig.name}
            key="og:site_name"
          />
          <meta property="og:title" content={pageTitle()} key="og:title" />
          <meta
            property="og:description"
            content={siteConfig.description}
            key="og:description"
          />
          <meta
            property="og:locale"
            content={siteConfig.locale}
            key="og:locale"
          />
          <meta
            property="og:image"
            content={absoluteUrl(siteConfig.ogImage)}
            key="og:image"
          />
          <meta name="twitter:card" content="summary" key="twitter:card" />
        </Head>
        <div
          className={`${geistSans.variable} ${geistMono.variable} font-sans`}
        >
          <Component {...pageProps} />
        </div>
      </TooltipProvider>
    </ThemeProvider>
  );
}
