import { Fragment } from "react";
import { useRouter } from "next/router";

import { defaultLocale, getMessage, translate } from "@/lib/i18n";

// Interpola mantendo nós React: quebra o texto nos `{placeholders}` e troca
// cada um pelo valor recebido, que pode ser JSX. Existe porque frase com
// trecho em destaque (`<strong>{email}</strong>`) não pode ser quebrada em
// duas chaves — a ordem das palavras muda de idioma para idioma, e metade de
// frase é intraduzível.
function richInterpolate(template, vars) {
  return template
    .split(/\{(\w+)\}/g)
    .map((part, index) =>
      index % 2 === 0 ? (
        part
      ) : (
        <Fragment key={index}>{vars?.[part] ?? `{${part}}`}</Fragment>
      )
    );
}

function prefixed(namespace, key) {
  return namespace ? `${namespace}.${key}` : key;
}

// `namespace` evita repetir o prefixo em cada chamada:
// `useTranslations("auth.login")` faz `t("title")` resolver `auth.login.title`.
export function useTranslations(namespace) {
  const { locale } = useRouter();
  const active = locale ?? defaultLocale;

  return (key, vars) => translate(active, prefixed(namespace, key), vars);
}

// Versão para frase com trecho em JSX — hook separado em vez de `t.rich`
// porque pendurar propriedade na função devolvida é mutação, e o React
// Compiler (regra `react-hooks/immutability`) rejeita.
export function useRichTranslations(namespace) {
  const { locale } = useRouter();
  const active = locale ?? defaultLocale;

  return (key, vars) =>
    richInterpolate(getMessage(active, prefixed(namespace, key)), vars);
}
