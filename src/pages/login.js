import { useState } from "react";
import { useRouter } from "next/router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";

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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

function PasswordLoginForm() {
  const router = useRouter();
  const t = useTranslations("auth.login");
  const tRich = useRichTranslations("auth.login");
  const tRoot = useTranslations();
  const [serverError, setServerError] = useState(null);
  // Guarda o endereço que levou 403, não o campo em edição: o reenvio precisa
  // ir para a conta que de fato está pendente, mesmo que a pessoa comece a
  // digitar outra coisa depois de ler o aviso.
  const [unconfirmedEmail, setUnconfirmedEmail] = useState(null);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const form = useForm({
    resolver: zodResolver(createAuthSchemas(tRoot).loginPassword),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(values) {
    setServerError(null);
    setUnconfirmedEmail(null);
    setResent(false);

    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    });

    if (res.ok) {
      router.push("/");
      return;
    }

    if (res.status === 403) {
      const body = await res.json();
      if (body.error === "Account disabled") {
        setServerError(t("disabled"));
      } else {
        setServerError(t("unconfirmed"));
        setUnconfirmedEmail(values.email);
      }
    } else {
      setServerError(t("invalidCredentials"));
    }
  }

  async function onResendConfirmation() {
    setResending(true);
    await fetch("/api/auth/confirm/resend", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: unconfirmedEmail }),
    });
    setResending(false);
    setResent(true);
  }

  return (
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
        <FormField
          control={form.control}
          name="password"
          render={({ field }) => (
            <FormItem>
              <div className="flex items-center justify-between">
                <FormLabel>{tRoot("common.password")}</FormLabel>
                <Link
                  href="/forgot-password"
                  className="text-sm text-muted-foreground underline underline-offset-4"
                >
                  {t("forgotPassword")}
                </Link>
              </div>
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
        {/* A saída do beco sem saída da confirmação aparece só quando a
            pessoa esbarra nele — o 403 é o único momento em que reenviar o
            link faz sentido para quem está olhando. */}
        {unconfirmedEmail && !resent && (
          <Button
            type="button"
            variant="outline"
            onClick={onResendConfirmation}
            disabled={resending}
          >
            {resending ? t("resendingConfirmation") : t("resendConfirmation")}
          </Button>
        )}
        {resent && (
          <p className="text-sm text-muted-foreground">
            {tRich("confirmationResent", {
              email: <strong>{unconfirmedEmail}</strong>,
            })}
          </p>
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
  );
}

function CodeLoginForm() {
  const router = useRouter();
  const t = useTranslations("auth.login.otp");
  const tRich = useRichTranslations("auth.login.otp");
  const tRoot = useTranslations();
  const [step, setStep] = useState("request");
  const [otpEmail, setOtpEmail] = useState("");
  const [serverError, setServerError] = useState(null);

  const schemas = createAuthSchemas(tRoot);
  const requestForm = useForm({
    resolver: zodResolver(schemas.otpRequest),
    defaultValues: { email: "" },
  });
  const verifyForm = useForm({
    resolver: zodResolver(schemas.otpVerify),
    defaultValues: { email: "", code: "" },
  });

  async function onRequestCode(values) {
    setServerError(null);
    await fetch("/api/auth/otp/request", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    });
    // Always proceed — the API never reveals whether the email is registered.
    setOtpEmail(values.email);
    verifyForm.setValue("email", values.email);
    setStep("verify");
  }

  async function onVerifyCode(values) {
    setServerError(null);
    const res = await fetch("/api/auth/otp/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    });

    if (res.ok) {
      router.push("/");
      return;
    }

    setServerError(t("invalidCode"));
  }

  if (step === "request") {
    return (
      <Form {...requestForm}>
        <form
          onSubmit={requestForm.handleSubmit(onRequestCode)}
          className="grid gap-4"
        >
          <FormField
            control={requestForm.control}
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
            disabled={requestForm.formState.isSubmitting}
            className="w-full"
          >
            {requestForm.formState.isSubmitting ? t("sending") : t("send")}
          </Button>
        </form>
      </Form>
    );
  }

  return (
    <Form {...verifyForm}>
      <form
        onSubmit={verifyForm.handleSubmit(onVerifyCode)}
        className="grid gap-4"
      >
        <p className="text-sm text-muted-foreground">
          {tRich("sentTo", {
            email: <strong>{otpEmail}</strong>,
            length: authConfig.otpLength,
          })}
        </p>
        <FormField
          control={verifyForm.control}
          name="code"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("codeLabel")}</FormLabel>
              <FormControl>
                <Input
                  inputMode="numeric"
                  maxLength={authConfig.otpLength}
                  autoComplete="one-time-code"
                  placeholder={"0".repeat(authConfig.otpLength)}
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
          disabled={verifyForm.formState.isSubmitting}
          className="w-full"
        >
          {verifyForm.formState.isSubmitting ? t("verifying") : t("verify")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => setStep("request")}
        >
          {t("useAnotherEmail")}
        </Button>
      </form>
    </Form>
  );
}

export default function Login() {
  const t = useTranslations("auth.login");

  return (
    <AuthLayout
      title={t("title")}
      description={t("description")}
      footer={
        <>
          {t("footerQuestion")}{" "}
          <Link href="/signup" className="underline underline-offset-4">
            {t("footerAction")}
          </Link>
        </>
      }
    >
      <Tabs defaultValue="password">
        <TabsList className="w-full">
          <TabsTrigger value="password">{t("tabPassword")}</TabsTrigger>
          <TabsTrigger value="code">{t("tabCode")}</TabsTrigger>
        </TabsList>
        <TabsContent value="password" className="pt-4">
          <PasswordLoginForm />
        </TabsContent>
        <TabsContent value="code" className="pt-4">
          <CodeLoginForm />
        </TabsContent>
      </Tabs>
    </AuthLayout>
  );
}
