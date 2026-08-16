/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: "node",
  testMatch: ["<rootDir>/e2e/**/*.test.js"],
  setupFiles: ["<rootDir>/e2e/setup/load-env.js"],
  // Test files share one live Postgres/Maildev/`next dev` instance — a
  // `resetDb()` (TRUNCATE) in one file running concurrently with another
  // file's flow corrupts its state. Run suites one at a time instead.
  maxWorkers: 1,
  globalSetup: "<rootDir>/e2e/setup/global-setup.js",
  globalTeardown: "<rootDir>/e2e/setup/global-teardown.js",
  // E2E fixtures import ESM `src/**` modules (db client, schema, password
  // hashing) directly — see babel.jest.config.js for why this is a separate
  // config from Next's own build.
  transform: {
    "^.+\\.jsx?$": ["babel-jest", { configFile: "./babel.jest.config.js" }],
  },
};
