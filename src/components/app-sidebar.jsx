import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/router";
import {
  ChevronRight,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Settings,
} from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { siteConfig } from "@/config/site";
import { useTranslations } from "@/hooks/use-translations";

// `labelKey` resolve em `nav.*` do catálogo — o rótulo é texto de tela, o
// resto (ícone, rota, estado) é código.
const navItems = [{ labelKey: "dashboard", url: "/", icon: LayoutDashboard }];

// Ficam no menu do avatar, não na navegação: são telas *da conta*, e a
// navegação lateral é do produto. Manter as duas listas separadas é o que
// impede uma tela nova de cair no lugar errado por inércia.
const accountItems = [
  { labelKey: "billing", icon: CreditCard, url: "/billing" },
  { labelKey: "settings", url: "/settings", icon: Settings },
];

function SidebarBrand() {
  const { isMobile, state, toggleSidebar } = useSidebar();
  const t = useTranslations("nav");
  const collapsed = !isMobile && state === "collapsed";

  const logo = (
    <div className="relative flex size-6 shrink-0 items-center justify-center">
      <Image
        src={siteConfig.logo.src}
        alt={siteConfig.logo.alt}
        width={24}
        height={24}
        className="rounded-md"
        priority
      />
      {collapsed && (
        <ChevronRight className="absolute -right-1.5 -bottom-1.5 size-3 rounded-full bg-sidebar text-sidebar-foreground/60" />
      )}
    </div>
  );

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={toggleSidebar}
        aria-label={t("expandSidebar")}
        className="flex items-center px-2 py-1.5"
      >
        {logo}
      </button>
    );
  }

  return (
    <div className="flex items-center gap-2 px-2 py-1.5">
      {logo}
      <span className="text-sm font-semibold">{siteConfig.name}</span>
      <SidebarTrigger className="ml-auto size-6" />
    </div>
  );
}

function UserMenu({ user, onLogout }) {
  const t = useTranslations("nav");
  const initial = user.name.charAt(0).toUpperCase();

  const avatar = (
    <Avatar className="size-9">
      <AvatarFallback className="bg-muted-foreground/25 text-base font-medium text-foreground">
        {initial}
      </AvatarFallback>
    </Avatar>
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t("account.menuLabel")}
          className="flex w-full items-center gap-2 rounded-lg p-1 text-left outline-hidden transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring data-[state=open]:bg-sidebar-accent group-data-[collapsible=icon]:w-auto group-data-[collapsible=icon]:p-0 group-data-[collapsible=icon]:hover:bg-transparent"
        >
          {avatar}
          <div className="grid flex-1 group-data-[collapsible=icon]:hidden">
            <span className="truncate text-sm font-medium">{user.name}</span>
            <span className="truncate text-xs text-muted-foreground">
              {user.email}
            </span>
          </div>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="start"
        sideOffset={8}
        className="w-64"
      >
        <DropdownMenuLabel className="flex items-center gap-2 font-normal">
          {avatar}
          <span className="truncate text-sm" title={user.email}>
            {user.email}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {accountItems.map((item) =>
          item.comingSoon ? (
            <DropdownMenuItem key={item.labelKey} disabled>
              <item.icon />
              {t("comingSoon", { title: t(item.labelKey) })}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem key={item.labelKey} asChild>
              <Link href={item.url}>
                <item.icon />
                {t(item.labelKey)}
              </Link>
            </DropdownMenuItem>
          )
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onLogout}>
          <LogOut />
          {t("account.logout")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppSidebar({ user, ...props }) {
  const router = useRouter();
  const t = useTranslations("nav");

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <SidebarBrand />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>{t("groupLabel")}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map((item) => (
                <SidebarMenuItem key={item.labelKey}>
                  {/* O item ativo sai da rota atual, não de uma flag no
                      array — uma flag fixa marcaria o dashboard mesmo
                      estando em outra tela. */}
                  <SidebarMenuButton
                    asChild
                    isActive={router.pathname === item.url}
                    tooltip={t(item.labelKey)}
                  >
                    <Link href={item.url}>
                      <item.icon />
                      <span>{t(item.labelKey)}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:p-1">
        {user && <UserMenu user={user} onLogout={handleLogout} />}
      </SidebarFooter>
    </Sidebar>
  );
}
