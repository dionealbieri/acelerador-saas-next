const PORT = 3000;
const BASE_URL = `http://localhost:${PORT}`;

// REST API exposed by the Maildev container (docker-compose.yml, `npm run
// services:up`) — E2E tests poll it to read emails sent during the auth flow.
const MAILDEV_API_URL = "http://localhost:1080";

module.exports = { PORT, BASE_URL, MAILDEV_API_URL };
