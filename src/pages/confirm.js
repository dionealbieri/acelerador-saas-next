import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";

import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/hooks/use-translations";

const STATUS = { LOADING: "loading", SUCCESS: "success", ERROR: "error" };

export default function Confirm() {
  const router = useRouter();
  const t = useTranslations("auth.confirm");
  const [status, setStatus] = useState(STATUS.LOADING);
  const requested = useRef(false);

  useEffect(() => {
    if (!router.isReady || requested.current) return;
    requested.current = true;

    const token = router.query.token;
    const confirmed = token
      ? fetch(`/api/auth/confirm?token=${encodeURIComponent(token)}`).then(
          (res) => res.ok
        )
      : Promise.resolve(false);

    confirmed
      .then((ok) => setStatus(ok ? STATUS.SUCCESS : STATUS.ERROR))
      .catch(() => setStatus(STATUS.ERROR));
  }, [router.isReady, router.query.token]);

  return (
    <AuthLayout title={t("title")}>
      {status === STATUS.LOADING && (
        <p className="text-sm text-muted-foreground">{t("loading")}</p>
      )}
      {status === STATUS.SUCCESS && (
        <div className="grid gap-4">
          <p className="text-sm text-muted-foreground">{t("success")}</p>
          <Button asChild className="w-full">
            <Link href="/login">{t("successAction")}</Link>
          </Button>
        </div>
      )}
      {status === STATUS.ERROR && (
        <div className="grid gap-4">
          <p className="text-sm text-destructive">{t("error")}</p>
          <Button asChild variant="outline" className="w-full">
            <Link href="/login">{t("errorAction")}</Link>
          </Button>
        </div>
      )}
    </AuthLayout>
  );
}
