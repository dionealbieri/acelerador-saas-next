import { useEffect, useState } from "react";
import { useRouter } from "next/router";

import { DashboardLayout } from "@/components/dashboard-layout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireUser } from "@/lib/auth-guard";
import { useTranslations } from "@/hooks/use-translations";
import { siteConfig } from "@/config/site";

export async function getServerSideProps(context) {
  const user = await requireUser(context.req);
  if (!user) {
    return { redirect: { destination: "/login", permanent: false } };
  }

  return {
    props: { user: { id: user.id, name: user.name, email: user.email } },
  };
}

function formatPrice(priceCents, currency) {
  if (!priceCents) return null;
  return new Intl.NumberFormat(siteConfig.locale, {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(priceCents / 100);
}

function formatDate(value) {
  return new Date(value).toLocaleDateString(siteConfig.locale, {
    dateStyle: "long",
  });
}

const STATUS_VARIANT = {
  free: "outline",
  trialing: "secondary",
  active: "secondary",
  past_due: "destructive",
  canceled: "outline",
  incomplete: "outline",
  unpaid: "destructive",
};

const STATUS_LABEL_KEY = {
  free: "statusFree",
  trialing: "statusTrialing",
  active: "statusActive",
  past_due: "statusPastDue",
  canceled: "statusCanceled",
  incomplete: "statusIncomplete",
  unpaid: "statusUnpaid",
};

function CurrentPlanCard({ data }) {
  const t = useTranslations("billing.currentPlan");
  const { plan, subscription } = data;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div className="flex items-center gap-2">
          <span className="text-lg font-medium">{plan.name}</span>
          <Badge variant={STATUS_VARIANT[subscription.status] ?? "outline"}>
            {t(STATUS_LABEL_KEY[subscription.status] ?? "statusFree")}
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          {formatPrice(plan.priceCents, plan.currency)
            ? t("priceLabel", {
                price: formatPrice(plan.priceCents, plan.currency),
                interval: t(
                  plan.interval === "year" ? "intervalYear" : "intervalMonth"
                ),
              })
            : t("statusFree")}
        </p>
        {subscription.status === "past_due" && (
          <p className="text-sm text-destructive">{t("pastDueWarning")}</p>
        )}
        {subscription.trialEndsAt && (
          <p className="text-sm text-muted-foreground">
            {t("trialEndsAt", { date: formatDate(subscription.trialEndsAt) })}
          </p>
        )}
        {subscription.currentPeriodEnd && (
          <p className="text-sm text-muted-foreground">
            {t("currentPeriodEnd", {
              date: formatDate(subscription.currentPeriodEnd),
            })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function ChangePlanCard({ data, onError }) {
  const t = useTranslations("billing.changePlan");
  const [pendingPlanId, setPendingPlanId] = useState(null);
  // Redirecting via a state + effect, not a direct `window.location.href =`
  // inside the click handler — assigning to a global from render-adjacent
  // code is exactly what the React Compiler's purity check flags (see
  // CLAUDE.md, "Formatting & Lint").
  const [redirectUrl, setRedirectUrl] = useState(null);

  useEffect(() => {
    if (redirectUrl) window.location.href = redirectUrl;
  }, [redirectUrl]);

  async function onSubscribe(planId) {
    setPendingPlanId(planId);
    onError(null);

    const res = await fetch("/api/billing/checkout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ planId }),
    });

    if (res.ok) {
      const { url } = await res.json();
      setRedirectUrl(url);
      return;
    }

    setPendingPlanId(null);
    onError(t("failed"));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {data.availablePlans.map((plan) => {
          const isCurrent = plan.id === data.plan.id;
          return (
            <div
              key={plan.id}
              className="flex items-center justify-between gap-4 rounded-lg border p-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{plan.name}</span>
                  {isCurrent && (
                    <Badge variant="secondary">{t("currentBadge")}</Badge>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">
                  {formatPrice(plan.priceCents, plan.currency) ?? t("free")}
                </p>
              </div>
              <Button
                type="button"
                variant={isCurrent ? "outline" : "default"}
                disabled={
                  isCurrent ||
                  pendingPlanId === plan.id ||
                  plan.priceCents === 0
                }
                onClick={() => onSubscribe(plan.id)}
              >
                {pendingPlanId === plan.id
                  ? t("submitting")
                  : plan.priceCents === 0
                    ? t("free")
                    : t("switchPlan")}
              </Button>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function ManageBillingCard() {
  const t = useTranslations("billing.managePortal");
  const [pending, setPending] = useState(false);
  const [serverError, setServerError] = useState(null);
  const [noBillingAccount, setNoBillingAccount] = useState(false);
  const [redirectUrl, setRedirectUrl] = useState(null);

  useEffect(() => {
    if (redirectUrl) window.location.href = redirectUrl;
  }, [redirectUrl]);

  async function onManage() {
    setPending(true);
    setServerError(null);

    const res = await fetch("/api/billing/portal", { method: "POST" });

    if (res.ok) {
      const { url } = await res.json();
      setRedirectUrl(url);
      return;
    }

    setPending(false);
    if (res.status === 409) {
      setNoBillingAccount(true);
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
      <CardContent className="grid gap-3">
        {serverError && (
          <p className="text-sm text-destructive">{serverError}</p>
        )}
        {noBillingAccount && (
          <p className="text-sm text-muted-foreground">
            {t("noBillingAccountYet")}
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={pending || noBillingAccount}
          onClick={onManage}
          className="justify-self-start"
        >
          {pending ? t("submitting") : t("button")}
        </Button>
      </CardContent>
    </Card>
  );
}

export default function Billing({ user }) {
  const router = useRouter();
  const t = useTranslations("billing");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  // A session can be valid but have no active organization — the platform
  // admin bootstrapped by `npm run db:seed` (src/db/seed.js) never gets one,
  // since staff and tenant membership are orthogonal axes (ROADMAP.md
  // "Admin / backoffice de plataforma"). `/` already renders an empty state
  // for that case instead of crashing; this page does the same rather than
  // assuming the 200 response it wants.
  const [noOrganization, setNoOrganization] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/billing/subscription").then((res) => {
      if (cancelled) return;
      if (res.status === 404) {
        setNoOrganization(true);
        return;
      }
      res.json().then((json) => {
        if (!cancelled) setData(json);
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!router.query.checkout) return;
    const { checkout, ...rest } = router.query;
    router.replace({ pathname: router.pathname, query: rest }, undefined, {
      shallow: true,
    });
  }, [router]);

  const checkoutFlash = router.query.checkout;

  return (
    <DashboardLayout title={t("title")} user={user}>
      <div className="grid max-w-2xl gap-4">
        {checkoutFlash === "success" && (
          <p className="text-sm text-muted-foreground">
            {t("checkoutBanner.success")}
          </p>
        )}
        {checkoutFlash === "cancel" && (
          <p className="text-sm text-muted-foreground">
            {t("checkoutBanner.cancel")}
          </p>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {noOrganization && (
          <p className="text-sm text-muted-foreground">{t("noOrganization")}</p>
        )}
        {data && (
          <>
            <CurrentPlanCard data={data} />
            {data.canManageBilling && (
              <ChangePlanCard data={data} onError={setError} />
            )}
            {data.canManageBilling && <ManageBillingCard />}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
