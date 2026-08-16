import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { MoreHorizontal } from "lucide-react";

import { AdminLayout } from "@/components/admin-layout";
import { requireStaff } from "@/lib/auth-guard";
import { createAdminSchemas } from "@/lib/schemas/admin";
import { useTranslations } from "@/hooks/use-translations";
import { siteConfig } from "@/config/site";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
  DialogClose,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

function formatDateTime(value) {
  return new Date(value).toLocaleString(siteConfig.locale, {
    dateStyle: "short",
    timeStyle: "short",
  });
}

export async function getServerSideProps(context) {
  const user = await requireStaff(context.req);
  if (!user) {
    return { notFound: true };
  }

  return { props: { currentUserId: user.id } };
}

function CreateUserDialog({ onCreated }) {
  const t = useTranslations("admin.users.create");
  const tRoot = useTranslations();
  const [open, setOpen] = useState(false);
  const [serverError, setServerError] = useState(null);
  const form = useForm({
    resolver: zodResolver(createAdminSchemas(tRoot).createUser),
    defaultValues: { name: "", email: "" },
  });

  async function onSubmit(values) {
    setServerError(null);
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    });

    if (res.ok) {
      form.reset();
      setOpen(false);
      onCreated();
      return;
    }

    setServerError(res.status === 409 ? t("duplicate") : t("failed"));
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          form.reset();
          setServerError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button>{t("trigger")}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{tRoot("common.name")}</FormLabel>
                  <FormControl>
                    <Input autoComplete="off" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{tRoot("common.email")}</FormLabel>
                  <FormControl>
                    <Input
                      type="email"
                      autoComplete="off"
                      placeholder={tRoot("common.emailPlaceholder")}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {serverError && (
              <p className="text-sm text-destructive">{serverError}</p>
            )}
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  {tRoot("common.close")}
                </Button>
              </DialogClose>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? t("submitting") : t("submit")}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// One menu instead of a row of buttons — Reenviar only makes sense while
// the account isn't disabled (a fresh link would just lead to a login that
// still fails, see `resendAccess`), and Desativar/Ativar isn't offered on
// the staff member's own row (see the `disable` route's self-check).
function UserActionsMenu({ user, isSelf, onChanged }) {
  const t = useTranslations("admin.users");
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState(null);

  async function onResend() {
    setPending(true);
    setFeedback(null);
    const res = await fetch(`/api/admin/users/${user.id}/resend`, {
      method: "POST",
    });
    setPending(false);
    setFeedback(res.ok ? "resendSuccess" : "resendFailed");
  }

  async function onToggleStatus() {
    const action = user.disabledAt ? "enable" : "disable";
    setPending(true);
    setFeedback(null);
    const res = await fetch(`/api/admin/users/${user.id}/${action}`, {
      method: "POST",
    });
    setPending(false);

    if (res.ok) {
      onChanged();
    } else {
      setFeedback(user.disabledAt ? "enableFailed" : "disableFailed");
    }
  }

  return (
    <div className="flex items-center justify-end gap-2">
      {feedback && (
        <span
          className={
            feedback.endsWith("Failed")
              ? "text-xs text-destructive"
              : "text-xs text-muted-foreground"
          }
        >
          {t(feedback)}
        </span>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" disabled={pending}>
            <MoreHorizontal />
            <span className="sr-only">{t("actionsMenu")}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {!user.disabledAt && (
            <DropdownMenuItem onSelect={onResend}>
              {t("resend")}
            </DropdownMenuItem>
          )}
          {!isSelf && (
            <DropdownMenuItem
              variant={user.disabledAt ? "default" : "destructive"}
              onSelect={onToggleStatus}
            >
              {user.disabledAt ? t("enable") : t("disable")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export default function AdminUsers({ currentUserId }) {
  const t = useTranslations("admin.users");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  // Bumped instead of calling the fetch imperatively (e.g. after creating a
  // user) — the effect below only ever reacts to its own dependencies
  // changing, same shape as confirm.js's fetch-in-effect.
  const [refreshKey, setRefreshKey] = useState(0);
  const [data, setData] = useState(null);

  useEffect(() => {
    const params = new URLSearchParams({ page: String(page) });
    if (q) params.set("q", q);

    let cancelled = false;
    fetch(`/api/admin/users?${params}`)
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled) setData(json);
      });

    return () => {
      cancelled = true;
    };
  }, [q, page, refreshKey]);

  const totalPages = data
    ? Math.max(1, Math.ceil(data.total / data.pageSize))
    : 1;

  return (
    <AdminLayout title={t("title")}>
      <div className="flex items-center justify-between gap-4">
        <Input
          value={q}
          onChange={(event) => {
            setPage(1);
            setQ(event.target.value);
          }}
          placeholder={t("searchPlaceholder")}
          className="max-w-xs"
        />
        <CreateUserDialog
          onCreated={() => setRefreshKey((current) => current + 1)}
        />
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("columns.createdAt")}</TableHead>
            <TableHead>{t("columns.name")}</TableHead>
            <TableHead>{t("columns.email")}</TableHead>
            <TableHead>{t("columns.status")}</TableHead>
            <TableHead>{t("columns.plan")}</TableHead>
            <TableHead>{t("columns.renewsAt")}</TableHead>
            <TableHead>{t("columns.confirmedAt")}</TableHead>
            <TableHead>{t("columns.lastLoginAt")}</TableHead>
            <TableHead className="text-right">{t("columns.actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data?.items.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={9}
                className="text-center text-muted-foreground"
              >
                {t("empty")}
              </TableCell>
            </TableRow>
          )}
          {data?.items.map((item) => (
            <TableRow key={item.id}>
              <TableCell>{formatDateTime(item.createdAt)}</TableCell>
              <TableCell>{item.name}</TableCell>
              <TableCell>{item.email}</TableCell>
              <TableCell>
                <Badge variant={item.active ? "secondary" : "outline"}>
                  {item.active ? t("statusActive") : t("statusInactive")}
                </Badge>
              </TableCell>
              <TableCell>{item.planName ?? t("noPlan")}</TableCell>
              <TableCell>
                {item.currentPeriodEnd
                  ? formatDateTime(item.currentPeriodEnd)
                  : t("noRenewal")}
              </TableCell>
              <TableCell>
                {item.confirmedAt
                  ? formatDateTime(item.confirmedAt)
                  : t("notConfirmed")}
              </TableCell>
              <TableCell>
                {item.lastLoginAt
                  ? formatDateTime(item.lastLoginAt)
                  : t("neverLoggedIn")}
              </TableCell>
              <TableCell>
                <UserActionsMenu
                  user={item}
                  isSelf={item.id === currentUserId}
                  onChanged={() => setRefreshKey((current) => current + 1)}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {data && (
        <div className="flex items-center justify-end gap-4">
          <span className="text-sm text-muted-foreground">
            {t("pagination.pageInfo", { page, totalPages })}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((current) => current - 1)}
          >
            {t("pagination.previous")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((current) => current + 1)}
          >
            {t("pagination.next")}
          </Button>
        </div>
      )}
    </AdminLayout>
  );
}
