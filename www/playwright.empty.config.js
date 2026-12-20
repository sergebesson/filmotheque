import { defineConfig } from "@playwright/test";
import { serialConfig as config } from "./playwright.config.js";

export default defineConfig({
	...config,
	testMatch: "**/empty-catalogue.spec.js",
	webServer: { ...config.webServer, command: "node tests/server.js --empty" },
});
