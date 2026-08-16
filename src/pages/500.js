import { ErrorPage } from "@/components/error-page";
import { useTranslations } from "@/hooks/use-translations";

export default function Custom500() {
  const t = useTranslations("errors.serverError");

  return (
    <ErrorPage
      statusCode={500}
      title={t("title")}
      description={t("description")}
    />
  );
}
