import { AdminLayout } from "@/components/admin-layout";
import { requireStaff } from "@/lib/auth-guard";
import { getUserStats } from "@/lib/admin-users";
import { useTranslations } from "@/hooks/use-translations";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";

export async function getServerSideProps(context) {
  const user = await requireStaff(context.req);
  // 404, not a /login redirect: a redirect would confirm the area exists
  // to anyone who isn't staff, logged in or not (see requireStaff).
  if (!user) {
    return { notFound: true };
  }

  const stats = await getUserStats();

  return { props: { stats } };
}

export default function AdminDashboard({ stats }) {
  const tRoot = useTranslations("admin");
  const t = useTranslations("admin.stats");

  return (
    <AdminLayout title={tRoot("title")}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>{t("total")}</CardDescription>
            <CardTitle className="text-3xl">{stats.total}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>{t("active")}</CardDescription>
            <CardTitle className="text-3xl">{stats.active}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>{t("inactive")}</CardDescription>
            <CardTitle className="text-3xl">{stats.inactive}</CardTitle>
          </CardHeader>
        </Card>
      </div>
    </AdminLayout>
  );
}
