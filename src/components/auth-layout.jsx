import Head from "next/head";
import Image from "next/image";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { pageTitle, siteConfig } from "@/config/site";

export function AuthLayout({ title, description, children, footer }) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 bg-background p-4">
      {/* Mesmo contrato do DashboardLayout: o título da tela vira o da aba. */}
      <Head>
        <title>{pageTitle(title)}</title>
        <meta property="og:title" content={pageTitle(title)} key="og:title" />
      </Head>
      <div className="flex items-center gap-2">
        <Image
          src={siteConfig.logo.src}
          alt={siteConfig.logo.alt}
          width={24}
          height={24}
          className="rounded-md"
          priority
        />
        <span className="text-sm font-semibold">{siteConfig.name}</span>
      </div>
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
      {footer && (
        <div className="text-center text-sm text-muted-foreground">
          {footer}
        </div>
      )}
    </div>
  );
}
