import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { ArrowLeft, LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ModeToggle } from "@/components/mode-toggle";
import { Separator } from "@/components/ui/separator";
import { pageTitle } from "@/config/site";
import { useTranslations } from "@/hooks/use-translations";
import { cn } from "@/lib/utils";

// Deliberately not `DashboardLayout` + `AppSidebar` — those carry the
// tenant's nav items (Dashboard, Billing, Settings), which have no meaning
// here: platform staff crosses every tenant, it isn't inside one (see
// ROADMAP.md "Admin / backoffice de plataforma"). Text links instead of a
// full collapsible sidebar: three destinations still fit comfortably in the
// header — revisit once "visão do produto" adds a fourth.
const navItems = [
  { labelKey: "dashboard", url: "/admin" },
  { labelKey: "users", url: "/admin/users" },
  { labelKey: "plans", url: "/admin/plans" },
];

export function AdminLayout({ title, children }) {
  const router = useRouter();
  const t = useTranslations("admin");
  const tNav = useTranslations("nav");

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  return (
    <div className="flex min-h-svh flex-col">
      <Head>
        <title>{pageTitle(title)}</title>
        <meta property="og:title" content={pageTitle(title)} key="og:title" />
      </Head>
      <header className="flex h-14 shrink-0 items-center gap-4 border-b px-4">
        <h1 className="text-sm font-medium">{title}</h1>
        <nav className="flex items-center gap-4">
          {navItems.map((item) => (
            <Link
              key={item.url}
              href={item.url}
              className={cn(
                "text-sm text-muted-foreground hover:text-foreground",
                router.pathname === item.url && "font-medium text-foreground"
              )}
            >
              {t(`nav.${item.labelKey}`)}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="ghost" size="sm" asChild>
            <Link href="/">
              <ArrowLeft />
              {t("backToApp")}
            </Link>
          </Button>
          <Separator orientation="vertical" className="h-4" />
          <ModeToggle />
          <Button variant="ghost" size="icon-sm" onClick={handleLogout}>
            <LogOut />
            <span className="sr-only">{tNav("account.logout")}</span>
          </Button>
        </div>
      </header>
      <div className="flex flex-1 flex-col gap-4 p-4">{children}</div>
    </div>
  );
}
