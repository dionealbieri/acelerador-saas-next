import { useEffect, useState } from "react";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { MoreHorizontal } from "lucide-react";

import { AdminLayout } from "@/components/admin-layout";
import { requireStaff } from "@/lib/auth-guard";
import { useTranslations } from "@/hooks/use-translations";
import { siteConfig } from "@/config/site";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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

function formatPrice(priceCents, currency) {
  if (priceCents === 0) return null;
  return new Intl.NumberFormat(siteConfig.locale, {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(priceCents / 100);
}

// The plan form works with plain textareas for `features`/`limits` — one
// entry per line ("action:resource" for features, "key=value" for limits) —
// rather than a dynamic array-of-rows editor. Converted to the array/object
// shape the API expects right before the request; the server (zod, see
// src/lib/schemas/plans.js) is the final authority on validity either way.
function featuresToText(features) {
  return (features ?? []).join("\n");
}

function textToFeatures(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function limitsToText(limits) {
  return Object.entries(limits ?? {})
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
}

function textToLimits(text) {
  return Object.fromEntries(
    text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [key, value] = line.split("=");
        return [key?.trim(), Number(value)];
      })
      .filter(([key, value]) => key && Number.isFinite(value))
  );
}

function planFormSchema(t, { requireKey }) {
  return z.object({
    key: requireKey
      ? z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^[a-z0-9_-]+$/, t("admin.plans.validation.key"))
      : z.string().optional(),
    name: z.string().trim().min(1, t("auth.validation.required")),
    description: z.string().trim().optional(),
    priceCents: z.coerce.number().int().min(0),
    currency: z.string().trim().toLowerCase().length(3),
    interval: z.enum(["month", "year", "none"]),
    trialDays: z.coerce.number().int().min(0),
    featuresText: z.string(),
    limitsText: z.string(),
    active: z.boolean(),
    isDefault: z.boolean(),
  });
}

export async function getServerSideProps(context) {
  const user = await requireStaff(context.req);
  if (!user) {
    return { notFound: true };
  }

  return { props: {} };
}

function PlanFormDialog({ mode, plan, trigger, onSaved }) {
  const t = useTranslations(
    mode === "create" ? "admin.plans.create" : "admin.plans.edit"
  );
  // Field labels are shared between create/edit — only title/description/
  // submit/failure copy differs by mode.
  const tFields = useTranslations("admin.plans.fields");
  const tRoot = useTranslations();
  const [open, setOpen] = useState(false);
  const [serverError, setServerError] = useState(null);

  const defaultValues = {
    key: plan?.key ?? "",
    name: plan?.name ?? "",
    description: plan?.description ?? "",
    priceCents: plan?.priceCents ?? 0,
    currency: plan?.currency ?? "brl",
    interval: plan?.interval ?? "none",
    trialDays: plan?.trialDays ?? 0,
    featuresText: featuresToText(plan?.features),
    limitsText: limitsToText(plan?.limits),
    active: plan?.active ?? true,
    isDefault: plan?.isDefault ?? false,
  };

  const form = useForm({
    resolver: zodResolver(
      planFormSchema(tRoot, { requireKey: mode === "create" })
    ),
    defaultValues,
  });

  const priceCents = form.watch("priceCents");

  async function onSubmit(values) {
    setServerError(null);

    const body = {
      name: values.name,
      description: values.description || null,
      priceCents: values.priceCents,
      currency: values.currency,
      interval:
        values.priceCents > 0 && values.interval !== "none"
          ? values.interval
          : null,
      trialDays: values.trialDays,
      features: textToFeatures(values.featuresText),
      limits: textToLimits(values.limitsText),
      active: values.active,
      isDefault: values.isDefault,
    };
    if (mode === "create") body.key = values.key;

    const res = await fetch(
      mode === "create" ? "/api/admin/plans" : `/api/admin/plans/${plan.id}`,
      {
        method: mode === "create" ? "POST" : "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }
    );

    if (res.ok) {
      form.reset();
      setOpen(false);
      onSaved();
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
          form.reset(defaultValues);
          setServerError(null);
        }
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
            {mode === "create" && (
              <FormField
                control={form.control}
                name="key"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{tFields("key")}</FormLabel>
                    <FormControl>
                      <Input autoComplete="off" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}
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
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{tFields("description")}</FormLabel>
                  <FormControl>
                    <Textarea rows={2} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="priceCents"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{tFields("priceCents")}</FormLabel>
                    <FormControl>
                      <Input type="number" min={0} step={1} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="currency"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{tFields("currency")}</FormLabel>
                    <FormControl>
                      <Input maxLength={3} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="interval"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{tFields("interval")}</FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                      disabled={priceCents === 0}
                    >
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="none">
                          {tFields("intervalNone")}
                        </SelectItem>
                        <SelectItem value="month">
                          {tFields("intervalMonth")}
                        </SelectItem>
                        <SelectItem value="year">
                          {tFields("intervalYear")}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="trialDays"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{tFields("trialDays")}</FormLabel>
                    <FormControl>
                      <Input type="number" min={0} step={1} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="featuresText"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{tFields("features")}</FormLabel>
                  <FormControl>
                    <Textarea rows={3} placeholder="read:example" {...field} />
                  </FormControl>
                  <p className="text-xs text-muted-foreground">
                    {tFields("featuresHint")}
                  </p>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="limitsText"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{tFields("limits")}</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={3}
                      placeholder="exampleItems=3"
                      {...field}
                    />
                  </FormControl>
                  <p className="text-xs text-muted-foreground">
                    {tFields("limitsHint")}
                  </p>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="flex items-center gap-6">
              <FormField
                control={form.control}
                name="active"
                render={({ field }) => (
                  <FormItem className="flex items-center gap-2">
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </FormControl>
                    <Label>{tFields("active")}</Label>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="isDefault"
                render={({ field }) => (
                  <FormItem className="flex items-center gap-2">
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </FormControl>
                    <Label>{tFields("isDefault")}</Label>
                  </FormItem>
                )}
              />
            </div>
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

function PlanActionsMenu({ plan, onChanged }) {
  const t = useTranslations("admin.plans");
  const [pending, setPending] = useState(false);

  async function patch(body) {
    setPending(true);
    const res = await fetch(`/api/admin/plans/${plan.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    setPending(false);
    if (res.ok) onChanged();
  }

  return (
    <div className="flex items-center justify-end gap-2">
      <PlanFormDialog
        mode="edit"
        plan={plan}
        onSaved={onChanged}
        trigger={
          <Button variant="ghost" size="sm">
            {t("editTrigger")}
          </Button>
        }
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" disabled={pending}>
            <MoreHorizontal />
            <span className="sr-only">{t("actionsMenu")}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => patch({ active: !plan.active })}>
            {plan.active ? t("deactivate") : t("activate")}
          </DropdownMenuItem>
          {!plan.isDefault && (
            <DropdownMenuItem onSelect={() => patch({ isDefault: true })}>
              {t("makeDefault")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export default function AdminPlans() {
  const t = useTranslations("admin.plans");
  const [refreshKey, setRefreshKey] = useState(0);
  const [data, setData] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/plans")
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled) setData(json);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  return (
    <AdminLayout title={t("title")}>
      <div className="flex items-center justify-between gap-4">
        <div />
        <PlanFormDialog
          mode="create"
          onSaved={() => setRefreshKey((current) => current + 1)}
          trigger={<Button>{t("create.trigger")}</Button>}
        />
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("columns.name")}</TableHead>
            <TableHead>{t("columns.price")}</TableHead>
            <TableHead>{t("columns.interval")}</TableHead>
            <TableHead>{t("columns.trial")}</TableHead>
            <TableHead>{t("columns.status")}</TableHead>
            <TableHead>{t("columns.default")}</TableHead>
            <TableHead className="text-right">{t("columns.actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data?.items.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={7}
                className="text-center text-muted-foreground"
              >
                {t("empty")}
              </TableCell>
            </TableRow>
          )}
          {data?.items.map((plan) => (
            <TableRow key={plan.id}>
              <TableCell>{plan.name}</TableCell>
              <TableCell>
                {formatPrice(plan.priceCents, plan.currency) ?? t("free")}
              </TableCell>
              <TableCell>
                {plan.interval ? t(`intervalLabel.${plan.interval}`) : "—"}
              </TableCell>
              <TableCell>{plan.trialDays > 0 ? plan.trialDays : "—"}</TableCell>
              <TableCell>
                <Badge variant={plan.active ? "secondary" : "outline"}>
                  {plan.active ? t("statusActive") : t("statusInactive")}
                </Badge>
              </TableCell>
              <TableCell>
                {plan.isDefault && <Badge>{t("defaultBadge")}</Badge>}
              </TableCell>
              <TableCell>
                <PlanActionsMenu
                  plan={plan}
                  onChanged={() => setRefreshKey((current) => current + 1)}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </AdminLayout>
  );
}
