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

// O token vem daqui, e não de `router.query`, por causa da hidratação: numa
// página estática o query só é preenchido depois de montar, então o servidor
// renderizaria o formulário e o cliente trocaria pela mensagem de erro no
// primeiro render — mismatch de hidratação de verdade, visto no browser.
// Lendo no servidor, os dois lados renderizam a mesma coisa.
//
// Sem redirect de usuário logado, ao contrário de /login e /signup: quem
// ainda tem sessão neste dispositivo pode estar clicando no link justamente
// porque perdeu o acesso em outro. Mandar para o dashboard quebraria o único
// link que a pessoa tem.
export async function getServerSideProps(context) {
  return { props: { token: context.query.token ?? null } };
}

export default function ResetPassword({ token }) {
  const t = useTranslations("auth.resetPassword");
  const tRoot = useTranslations();
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState(null);
  const form = useForm({
    resolver: zodResolver(createAuthSchemas(tRoot).passwordReset),
    defaultValues: { password: "" },
  });

  async function onSubmit(values) {
    setServerError(null);
    const res = await fetch("/api/auth/password/reset", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token, password: values.password }),
    });

    if (res.ok) {
      setDone(true);
      return;
    }

    // The two failures the user can act on differently: an expired link is
    // worth asking for another one, an unknown or already-used one usually
    // means they clicked an older email.
    if (res.status === 410) {
      setServerError(t("expired"));
    } else if (res.status === 400) {
      setServerError(t("invalid"));
    } else {
      setServerError(t("failed"));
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
        <div className="grid gap-4">
          <p className="text-sm text-destructive">{t("invalid")}</p>
          <Button asChild variant="outline" className="w-full">
            <Link href="/forgot-password">{t("errorAction")}</Link>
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
        <Link href="/forgot-password" className="underline underline-offset-4">
          {t("errorAction")}
        </Link>
      }
    >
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
