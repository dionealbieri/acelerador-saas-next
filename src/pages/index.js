import { DashboardLayout } from "@/components/dashboard-layout";
import { requireUser } from "@/lib/auth-guard";
import { getActiveMembership } from "@/lib/organization-guard";
import { useTranslations } from "@/hooks/use-translations";

export async function getServerSideProps(context) {
  const user = await requireUser(context.req);
  if (!user) {
    return { redirect: { destination: "/login", permanent: false } };
  }

  // Every protected page resolves both halves of the request: who is asking
  // (session) and which tenant they're acting in (active_org cookie). The
  // organization carries the `features` that gate what the page may show.
  const organization = await getActiveMembership(context.req, user.id);

  return {
    props: {
      user: { id: user.id, name: user.name, email: user.email },
      organization: organization ?? null,
    },
  };
}

export default function Dashboard({ user }) {
  const t = useTranslations("dashboard");

  return (
    <DashboardLayout title={t("title")} user={user}>
      <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
        {t("empty")}
      </div>
    </DashboardLayout>
  );
}
