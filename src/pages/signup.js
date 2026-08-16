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
import { useRichTranslations, useTranslations } from "@/hooks/use-translations";

export async function getServerSideProps(context) {
  const user = await requireUser(context.req);
  if (user) {
    return { redirect: { destination: "/", permanent: false } };
  }
  return { props: {} };
}

export default function Signup() {
  const t = useTranslations("auth.signup");
  const tRich = useRichTranslations("auth.signup");
  const tRoot = useTranslations();
  const [serverError, setServerError] = useState(null);
  const [submittedEmail, setSubmittedEmail] = useState(null);
  const form = useForm({
    resolver: zodResolver(createAuthSchemas(tRoot).signup),
    defaultValues: { name: "", email: "", password: "" },
  });

  async function onSubmit(values) {
    setServerError(null);
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    });

    if (res.status === 201) {
      setSubmittedEmail(values.email);
      return;
    }

    if (res.status === 409) {
      setServerError(t("emailTaken"));
    } else {
      setServerError(t("failed"));
    }
  }

  if (submittedEmail) {
    return (
      <AuthLayout title={t("sent.title")}>
        <p className="text-sm text-muted-foreground">
          {tRich("sent.body", { email: <strong>{submittedEmail}</strong> })}
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={t("title")}
      description={t("description")}
      footer={
        <>
          {t("footerQuestion")}{" "}
          <Link href="/login" className="underline underline-offset-4">
            {t("footerAction")}
          </Link>
        </>
      }
    >
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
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
          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{tRoot("common.password")}</FormLabel>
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
