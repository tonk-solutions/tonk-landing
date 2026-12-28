import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

/**
 * Config usada solo por `npm run verify`. Reusa el Chromium del sistema y el
 * webServer de playwright.config.ts, y guarda screenshots aunque el test pase
 * para dejar evidencia en .herdr/verify.
 */
export default defineConfig({
  ...base,
  use: {
    ...base.use,
    screenshot: "on",
    trace: "on",
  },
});
