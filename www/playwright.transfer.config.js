import { defineConfig } from "@playwright/test";
import config from "./playwright.config.js";

export default defineConfig({
	...config,
	testIgnore: [],
	testMatch: "**/users-transfer.spec.js",
	webServer: undefined,
	// Les corps des requêtes et les téléchargements contiennent des mots de passe.
	use: { ...config.use, trace: "off", screenshot: "off" },
});
