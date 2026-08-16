import { ErrorPage } from "@/components/error-page";
import { useTranslations } from "@/hooks/use-translations";

// Fallback para status que não têm página estática própria (400, 403...) e
// para erros lançados em `getServerSideProps`/render que o Next não consegue
// atribuir a 404 nem 500 diretamente. `404.js`/`500.js` cobrem os dois casos
// mais comuns sozinhos; isto é o que sobra.
function Error({ statusCode }) {
  const namespace =
    statusCode === 404 ? "errors.notFound" : "errors.serverError";
  const t = useTranslations(namespace);

  return (
    <ErrorPage
      statusCode={statusCode}
      title={t("title")}
      description={t("description")}
    />
  );
}

Error.getInitialProps = ({ res, err }) => {
  const statusCode = res ? res.statusCode : err ? err.statusCode : 404;
  return { statusCode };
};

export default Error;
