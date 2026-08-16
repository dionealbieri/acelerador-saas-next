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
import { requireUser } from "@/lib/auth-guard";
import { authConfig } from "@/config/auth";
import { useRichTranslations, useTranslations } from "@/hooks/use-translations";

export async function getServerSideProps(context) {
  const user = await requireUser(context.req);
  if (user) {
    return { redirect: { destination: "/", permanent: false } };
  }
  return { props: {} };
}

export default function ForgotPassword() {
  const t = useTranslations("auth.forgotPassword");
  const tRich = useRichTranslations("auth.forgotPassword");
  const tRoot = useTranslations();
  const [submittedEmail, setSubmittedEmail] = useState(null);
  const form = useForm({
    resolver: zodResolver(createAuthSchemas(tRoot).passwordForgot),
    defaultValues: { email: "" },
  });

  async function onSubmit(values) {
    await fetch("/api/auth/password/forgot", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    });

    // No error branch on purpose: the API answers 200 either way so it can't
    // be used to find out which addresses are registered, and a screen that
    // showed "no such account" would hand that back.
    setSubmittedEmail(values.email);
  }

  if (submittedEmail) {
    return (
      <AuthLayout title={t("sent.title")}>
        <div className="grid gap-4">
          <p className="text-sm text-muted-foreground">
            {tRich("sent.body", {
              email: <strong>{submittedEmail}</strong>,
              minutes: authConfig.passwordResetTokenTtlMinutes,
            })}
          </p>
          <Button asChild variant="outline" className="w-full">
            <Link href="/login">{t("backToLogin")}</Link>
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={t("title")}
      description={t("description")}
      footer={
        <Link href="/login" className="underline underline-offset-4">
          {t("backToLogin")}
        </Link>
      }
    >
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{tRoot("common.email")}</FormLabel>
                <FormControl>
                  <Input
                    type="email"
                    autoComplete="email"
                    placeholder={tRoot("common.emailPlaceholder")}
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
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
