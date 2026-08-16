@AGENTS.md

# Formatting & Lint

This project has Prettier configured (`.prettierrc.json`) and an `.editorconfig`. Always follow these rules when writing or editing code: 2-space indentation, double quotes, semicolons, LF line endings, trailing commas per ES5, final newline. Do not hand-format code in a way that would conflict with what `prettier` would produce.

ESLint is configured via `eslint.config.mjs` (flat config) with `eslint-config-next` — note that Next.js 16 removed `next lint`, so linting runs through the ESLint CLI directly (`npm run lint`), not through Next's CLI. This includes the React Compiler-aware `react-hooks` rules (e.g. no impure calls like `Math.random()` during render, no synchronous `setState` inside effect bodies) since `reactCompiler: true` is set in `next.config.mjs` — prefer lazy `useState` initializers or `useSyncExternalStore` over patterns that trip those rules. `npm run format:check` and `npm run lint` both run in CI (`.github/workflows/ci.yml`) alongside `npm run build`.

# Tests

Only E2E, no unit tests (see `ROADMAP.md` for rationale). Tests live in `e2e/<área>/*.test.js` — one folder per domain (`auth/`, `organizations/`, `system/` para health-checks e invariantes transversais) — and hit real HTTP routes with `fetch`, never importing/calling route handlers directly or mocking them. Shared code stays at the root of `e2e/`: `config.js`, `helpers/`, `setup/`. A new domain gets a new folder instead of a prefixed file at the root. `jest.config.js` wires `globalSetup`/`globalTeardown` (`e2e/setup/`) to spawn a real `next dev` on port 3000 before the suite and kill it after; tests read the URL from `e2e/config.js`, not `process.env`. Run with `npm test`. When adding a new API route, add its E2E coverage in the same PR.

# UI

Component/chart library is **shadcn/ui** + **Recharts**, styled with Tailwind CSS v4. Add new components with `npx shadcn@latest add <component>` (writes plain `.jsx`, no TypeScript — see `components.json`) instead of hand-rolling equivalents or introducing another component library. Theme colors live entirely in CSS variables in `src/styles/globals.css` (base color: zinc) — never hardcode colors in component `className`s; use the semantic tokens (`bg-primary`, `text-muted-foreground`, etc.) so themes stay swappable. Dark mode is class-based via `next-themes` (`src/components/theme-provider.jsx`), not `prefers-color-scheme` alone. See `ROADMAP.md` for the full rationale.

All buttons (native `<button>` and `[role="button"]`) get `cursor: pointer` by default via a global rule in `globals.css` — don't add `cursor-pointer` per component, and don't remove/override that base rule. That rule also covers Radix roles (`menuitem`, `option`, `tab`, `switch`); shadcn ships some of these components with a literal `cursor-default` class that wins over the base layer, so it's stripped locally on re-add (see `ui/dropdown-menu.jsx`).

# Config & i18n

**Nothing user-facing is hardcoded in a component or route.** Two sources:

- **Product identity** — `src/config/site.js` (name, description, URL, logo, OG/theme metadata, contacts) and `src/config/auth.js` (token TTLs, OTP length). What changes _per product_, versioned. What changes _per environment_ stays an env var (`APP_URL`, `SMTP_*`, `DATABASE_URL*`, `AUTH_SECRET`) — this module is imported by client components, so it can never read `process.env`.
- **Visible text** — `src/messages/pt-BR.js`. Read it with `useTranslations(namespace)` in components (`useRichTranslations` when the sentence embeds JSX, e.g. a bold email) and `getTranslator()` in API routes. Zod messages come from `createAuthSchemas(t)`, not module-level constants. Page titles go through `pageTitle()` in the layouts — pages don't write their own `<Head>`.

The template ships pt-BR only; a second locale means adding `src/messages/<locale>.js`, registering it in `src/lib/i18n.js` and in `i18n.locales` of `next.config.mjs`. Screen-reader text inside `ui/sidebar.jsx` and `ui/sheet.jsx` was translated locally — re-adding those shadcn components reverts it.
