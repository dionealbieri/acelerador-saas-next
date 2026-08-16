// Scoped to Jest only (wired up via the `transform` option in jest.config.js)
// so it never gets picked up by Next.js's own SWC build — a root
// `babel.config.js`/`.babelrc` would make Next fall back to Babel for the
// whole app, disabling the React Compiler SWC integration. Its only job is
// letting Jest `require()` the ESM `src/**` modules that E2E fixtures import
// directly (db client, schema, password hashing) — test files themselves
// stay CommonJS.
module.exports = {
  plugins: ["@babel/plugin-transform-modules-commonjs"],
};
