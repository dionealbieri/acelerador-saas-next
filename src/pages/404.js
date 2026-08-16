import { ErrorPage } from "@/components/error-page";
import { useTranslations } from "@/hooks/use-translations";

export default function Custom404() {
  const t = useTranslations("errors.notFound");

  return (
    <ErrorPage
      statusCode={404}
      title={t("title")}
      description={t("description")}
    />
  );
}
