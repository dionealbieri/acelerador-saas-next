import Head from "next/head";
import Link from "next/link";
import { Home } from "lucide-react";

import { Button } from "@/components/ui/button";
import { pageTitle } from "@/config/site";
import { useTranslations } from "@/hooks/use-translations";

// Compartilhado por 404, 500 e o fallback de `_error.js` — mesmo esqueleto
// visual, só o código e a mensagem mudam por chamador.
export function ErrorPage({ statusCode, title, description }) {
  const t = useTranslations("errors");

  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-4 bg-background p-4 text-center">
      <Head>
        <title>{pageTitle(title)}</title>
      </Head>
      <p className="text-sm font-medium text-muted-foreground">{statusCode}</p>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="max-w-sm text-sm text-muted-foreground">{description}</p>
      <Button asChild className="mt-2">
        <Link href="/">
          <Home />
          {t("backHome")}
        </Link>
      </Button>
    </div>
  );
}
