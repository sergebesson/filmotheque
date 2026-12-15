import { accessSync, constants } from "node:fs";
import { defineConfig } from "@playwright/test";

function chromiumExecutablePath() {
	const configured = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
	if (configured) { return configured; }
	const chromium = "/usr/bin/chromium";
	try {
		accessSync(chromium, constants.X_OK);
		return chromium;
	} catch {
		return undefined; // Laisser Playwright choisir son navigateur.
	}
}

export const serialConfig = defineConfig({
	testDir: "./tests",
	testMatch: "**/!(empty-catalogue|users-transfer).spec.js",
	reporter: "list",
	workers: 1,
	use: {
		baseURL: "http://localhost:4173",
		httpCredentials: { username: "serge", password: "test-admin" },
		launchOptions: { executablePath: chromiumExecutablePath() },
		screenshot: "only-on-failure",
		trace: process.env.TRACE === "true" ? "retain-on-failure" : "off",
	},
	// Deux contextes Chromium, pas Safari/iOS ni un appareil réel. Le lecteur hérite
	// de ces options et surcharge seulement les credentials dans client.spec.js.
	projects: [
		{ name: "desktop", workers: 1, use: { viewport: { width: 1280, height: 800 } } },
		{
			name: "mobile",
			workers: 1,
			use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
			// Les scénarios sans navigateur sont déjà exécutés dans le projet desktop.
			testIgnore: "**/{configuration,http,stores,movie-stream}.spec.js",
			grepInvert: /@desktopOnly/,
		},
	],
	webServer: {
		command: "node tests/server.js",
		url: "http://localhost:4173/logout",
		reuseExistingServer: false,
		gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
	},
});

// Chaque profil conserve un seul worker et sa propre base, y compris pour les statistiques.
const mobileURL = "http://127.0.0.2:4173";
const parallel = process.platform === "linux" && process.env.PLAYWRIGHT_SERIAL !== "true";
export default parallel ? defineConfig({
	...serialConfig,
	workers: 2,
	projects: serialConfig.projects.map(project => project.name === "mobile" ?
		{ ...project, use: { ...project.use, baseURL: mobileURL } } : project),
	webServer: [
		serialConfig.webServer,
		{ ...serialConfig.webServer, command: "node tests/server.js --mobile", url: `${mobileURL}/logout` },
	],
}) : serialConfig;
