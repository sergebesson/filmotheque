import { defineConfig } from "@playwright/test";

export const serialConfig = defineConfig({
	testDir: "./tests",
	testMatch: "**/!(empty-catalogue|users-transfer).spec.js",
	reporter: "list",
	workers: 1,
	use: {
		baseURL: "http://localhost:4173",
		httpCredentials: { username: "serge", password: "test-admin" },
		launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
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
