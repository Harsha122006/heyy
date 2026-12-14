import { createApiApp } from "../server/apiApp";

// Vercel serves the Vite bundle as static output. Export the API-only
// Express app directly so @vercel/node can invoke it using its native
// Express adapter without a second async handler wrapper.
const app = createApiApp().app;

export default app;
