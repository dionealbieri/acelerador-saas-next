import { useState } from "react";
import { useRouter } from "next/router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { DashboardLayout } from "@/components/dashboard-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { createAuthSchemas } from "@/lib/schemas/auth";
import { requireUser } from "@/lib/auth-guard";
import { useTranslations } from "@/hooks/use-translations";

export async function getServerSideProps(context) {
  const user = await requireUser(context.req);
  if (!user) {
    return { redirect: { destination: "/login", permanent: false } };
  }

  return {
    props: { user: { id: user.id, name: user.name, email: user.email } },
  };
}

function ProfileCard({ user, onUpdated }) {
  const t = useTranslations("auth.settings.profile");
  const tRoot = useTranslations();
  const [serverError, setServerError] = useState(null);
  const [done, setDone] = useState(false);
  const form = useForm({
    resolver: zodResolver(createAuthSchemas(tRoot).profileUpdate),
    defaultValues: { name: user.name },
  });

  async function onSubmit(values) {
    setServerError(null);
    setDone(false);

    const res = await fetch("/api/auth/me", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    });

    if (res.ok) {
      const body = await res.json();
      onUpdated(body);
      setDone(true);
      return;
    }

    setServerError(t("failed"));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="grid max-w-sm gap-4"
          >
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{tRoot("common.name")}</FormLabel>
                  <FormControl>
                    <Input autoComplete="name" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {serverError && (
              <p className="text-sm text-destructive">{serverError}</p>
            )}
            {done && (
              <p className="text-sm text-muted-foreground">{t("success")}</p>
            )}
            <Button
              type="submit"
              disabled={form.formState.isSubmitting}
              className="justify-self-start"
            >
              {form.formState.isSubmitting ? t("submitting") : t("submit")}
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}

function ChangePasswordCard() {
  const t = useTranslations("auth.settings.password");
  const tRoot = useTranslations();
  const [serverError, setServerError] = useState(null);
  const [done, setDone] = useState(false);
  const form = useForm({
    resolver: zodResolver(createAuthSchemas(tRoot).passwordChange),
    defaultValues: { currentPassword: "", password: "" },
  });

  async function onSubmit(values) {
    setServerError(null);
    setDone(false);

    const res = await fetch("/api/auth/password/change", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    });

    if (res.ok) {
      // A resposta reemitiu o cookie desta aba, então não há redirect para o
      // login — a sessão daqui segue viva de propósito (ver password/change).
      form.reset();
      setDone(true);
      return;
    }

    setServerError(res.status === 403 ? t("wrongPassword") : t("failed"));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="grid max-w-sm gap-4"
          >
            <FormField
              control={form.control}
              name="currentPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("currentPassword")}</FormLabel>
                  <FormControl>
                    <Input
                      type="password"
                      autoComplete="current-password"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("newPassword")}</FormLabel>
                  <FormControl>
                    <Input
                      type="password"
                      autoComplete="new-password"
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
            {done && (
              <p className="text-sm text-muted-foreground">{t("success")}</p>
            )}
            <Button
              type="submit"
              disabled={form.formState.isSubmitting}
              className="justify-self-start"
            >
              {form.formState.isSubmitting ? t("submitting") : t("submit")}
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}

function SessionsCard() {
  const t = useTranslations("auth.settings.sessions");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState(null);

  async function onRevoke() {
    setPending(true);
    setServerError(null);
    setDone(false);

    const res = await fetch("/api/auth/sessions/revoke", { method: "POST" });

    setPending(false);
    if (res.ok) {
      setDone(true);
      return;
    }
    setServerError(t("failed"));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {serverError && (
          <p className="text-sm text-destructive">{serverError}</p>
        )}
        {done && (
          <p className="text-sm text-muted-foreground">{t("success")}</p>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={onRevoke}
          disabled={pending}
          className="justify-self-start"
        >
          {pending ? t("submitting") : t("submit")}
        </Button>
      </CardContent>
    </Card>
  );
}

function DeleteAccountCard() {
  const router = useRouter();
  const t = useTranslations("auth.settings.danger");
  const tRoot = useTranslations();
  const [serverError, setServerError] = useState(null);
  const form = useForm({
    resolver: zodResolver(createAuthSchemas(tRoot).accountDelete),
    defaultValues: { currentPassword: "" },
  });

  async function onSubmit(values) {
    setServerError(null);

    const res = await fetch("/api/auth/me", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    });

    if (res.ok) {
      router.push("/login");
      return;
    }

    if (res.status === 409) {
      // O 409 traz *quais* organizações travaram a exclusão — dizer só "não
      // foi possível" deixaria a pessoa sem saber onde agir.
      const body = await res.json();
      const names = (body.organizations ?? []).map((o) => o.name).join(", ");
      setServerError(t("blocked", { organizations: names }));
      return;
    }

    setServerError(res.status === 403 ? t("wrongPassword") : t("failed"));
  }

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="text-destructive">{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="grid max-w-sm gap-4"
          >
            <FormField
              control={form.control}
              name="currentPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{tRoot("common.password")}</FormLabel>
                  <FormControl>
                    <Input
                      type="password"
                      autoComplete="current-password"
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
            <Button
              type="submit"
              variant="destructive"
              disabled={form.formState.isSubmitting}
              className="justify-self-start"
            >
              {form.formState.isSubmitting ? t("submitting") : t("submit")}
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}

export default function Settings({ user: initialUser }) {
  const t = useTranslations("auth.settings");
  // Lifted so the sidebar's `UserMenu` (fed by `DashboardLayout`'s `user`
  // prop) reflects a renamed profile right away, without a full reload.
  const [user, setUser] = useState(initialUser);

  return (
    <DashboardLayout title={t("title")} user={user}>
      <div className="grid max-w-2xl gap-4">
        <ProfileCard
          user={user}
          onUpdated={(updated) =>
            setUser((current) => ({ ...current, ...updated }))
          }
        />
        <ChangePasswordCard />
        <SessionsCard />
        <DeleteAccountCard />
      </div>
    </DashboardLayout>
  );
}
