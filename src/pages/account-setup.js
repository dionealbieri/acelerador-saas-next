import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { createAuthSchemas } from "@/lib/schemas/auth";
import { useTranslations } from "@/hooks/use-translations";
import { siteConfig } from "@/config/site";

// Same reasoning as reset-password.js: the token comes from the server, not
// `router.query`, to avoid a hydration mismatch between the form the server
// renders and the error state the client would render first before the
// query string is available.
export async function getServerSideProps(context) {
  return { props: { token: context.query.token ?? null } };
}

export default function AccountSetup({ token }) {
  const t = useTranslations("auth.accountSetup");
  const tRoot = useTranslations();
  const [done, setDone] = useState(false);
  // Guides which errors also point at support (see below), instead of
  // comparing already-translated strings back to themselves.
  const [errorKind, setErrorKind] = useState(null);
  const form = useForm({
    // Mesma regra de senha da tela de reset — só o endpoint muda.
    resolver: zodResolver(createAuthSchemas(tRoot).passwordReset),
    defaultValues: { password: "" },
  });

  async function onSubmit(values) {
    setErrorKind(null);
    const res = await fetch("/api/auth/account-setup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token, password: values.password }),
    });

    if (res.ok) {
      setDone(true);
      return;
    }

    if (res.status === 410) {
      setErrorKind("expired");
    } else if (res.status === 400) {
      setErrorKind("invalid");
    } else {
      setErrorKind("failed");
    }
  }

  if (done) {
    return (
      <AuthLayout title={t("title")}>
        <div className="grid gap-4">
          <p className="text-sm text-muted-foreground">{t("success")}</p>
          <Button asChild className="w-full">
            <Link href="/login">{t("successAction")}</Link>
          </Button>
        </div>
      </AuthLayout>
    );
  }

  if (!token) {
    return (
      <AuthLayout title={t("title")}>
        <p className="text-sm text-destructive">
          {t("contactSupport", {
            supportEmail: siteConfig.contact.supportEmail,
          })}
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t("title")} description={t("description")}>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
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
          {errorKind && (
            <div className="grid gap-2">
              <p className="text-sm text-destructive">{t(errorKind)}</p>
              {(errorKind === "invalid" || errorKind === "expired") && (
                <p className="text-sm text-muted-foreground">
                  {t("contactSupport", {
                    supportEmail: siteConfig.contact.supportEmail,
                  })}
                </p>
              )}
            </div>
          )}
          <Button
            type="submit"
            disabled={form.formState.isSubmitting}
            className="w-full"
          >
            {form.formState.isSubmitting ? t("submitting") : t("submit")}
          </Button>
        </form>
      </Form>
    </AuthLayout>
  );
}
