import Head from "next/head";

import { AppSidebar } from "@/components/app-sidebar";
import { ModeToggle } from "@/components/mode-toggle";
import { Separator } from "@/components/ui/separator";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { pageTitle } from "@/config/site";

export function DashboardLayout({ title, user, children }) {
  return (
    <SidebarProvider>
      {/* O mesmo `title` que nomeia o header também nomeia a aba — nenhuma
          página precisa repetir um `<Head>` só para isso. */}
      <Head>
        <title>{pageTitle(title)}</title>
        <meta property="og:title" content={pageTitle(title)} key="og:title" />
      </Head>
      <AppSidebar user={user} />
      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="md:hidden" />
          <Separator orientation="vertical" className="h-4 md:hidden" />
          <h1 className="text-sm font-medium">{title}</h1>
          <ModeToggle className="ml-auto" />
        </header>
        <div className="flex flex-1 flex-col gap-4 p-4">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
