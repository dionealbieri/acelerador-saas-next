const { loadEnvConfig } = require("@next/env");

// Fixture helpers (e2e/helpers/db.js) import src/db/client.js directly into
// the Jest worker process, bypassing `next dev` entirely — unlike `next
// dev`, Jest doesn't load `.env`/`.env.local` on its own. Reusing Next's own
// loader keeps this in sync with whatever `next dev` reads, instead of a
// second hand-rolled env-loading path.
loadEnvConfig(process.cwd());
