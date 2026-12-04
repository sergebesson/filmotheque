import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { inspect } from "node:util";
import { startFixture } from "../../www/tests/server.js";
import { Server } from "../server.js";
import { LoadConfiguration } from "../services/load-configuration.js";
import { StatisticsStore } from "../stores/statistics.store.js";
import { UsersStore } from "../stores/users.store.js";

test("configuration TMDB : valeur par défaut et priorité de l’environnement", async(testContext) => {
	const directory = await fs.mkdtemp(path.join(tmpdir(), "filmotheque-config-"));
	const previousKey = process.env.TMDB_API_KEY;
	testContext.after(async() => {
		if (previousKey === undefined) {
			delete process.env.TMDB_API_KEY;
		} else {
			process.env.TMDB_API_KEY = previousKey;
		}
		await fs.rm(directory, { recursive: true, force: true });
	});

	delete process.env.TMDB_API_KEY;
	const defaultConfig = await new LoadConfiguration().load();
	assert.equal(defaultConfig.getValue("tmdb.apiKey"), "à définir");

	const filename = path.join(directory, "configuration.json");
	await fs.writeFile(filename, JSON.stringify({ tmdb: { apiKey: "fixture-cle-fichier" } }));
	const config = new LoadConfiguration(filename);
	assert.equal((await config.load()).getValue("tmdb.apiKey"), "fixture-cle-fichier");

	process.env.TMDB_API_KEY = "fixture-cle-environnement";
	assert.equal((await config.load()).getValue("tmdb.apiKey"), "fixture-cle-environnement");
	process.env.TMDB_API_KEY = "";
	assert.equal((await config.load()).getValue("tmdb.apiKey"), "");
});

test("configuration TMDB : le diagnostic de lecture ne contient pas la clé", async(testContext) => {
	const directory = await fs.mkdtemp(path.join(tmpdir(), "filmotheque-config-invalid-"));
	testContext.after(async() => fs.rm(directory, { recursive: true, force: true }));
	const filename = path.join(directory, "configuration.yml");
	await fs.writeFile(filename, "tmdb:\n  apiKey: \"fixture-cle-yaml\n");

	await assert.rejects(new LoadConfiguration(filename).load(), error => {
		assert.ok(error.cause.includes(`Impossible de lire ${filename}`));
		assert.equal(inspect(error).includes("fixture-cle-yaml"), false);
		return true;
	});
});

test("configuration TMDB : la clé reste côté serveur", { timeout: 10000 }, async(testContext) => {
	const directory = await fs.mkdtemp(path.join(tmpdir(), "filmotheque-config-private-"));
	const apiKey = "fixture-cle-serveur";
	const previousKey = process.env.TMDB_API_KEY;
	let server;
	testContext.after(async() => {
		if (previousKey === undefined) {
			delete process.env.TMDB_API_KEY;
		} else {
			process.env.TMDB_API_KEY = previousKey;
		}
		await server?.close();
		await fs.rm(directory, { recursive: true, force: true });
	});

	process.env.TMDB_API_KEY = apiKey;
	server = await startFixture(directory, { movieCount: 1, logLevel: "info" });
	assert.equal(server.context.configLoader.getValue("tmdb.apiKey"), apiKey);

	const response = await fetch("http://localhost:4173/configuration", {
		headers: { Authorization: `Basic ${btoa("alice:test-alice")}` },
	});
	assert.equal(response.status, 200);
	const browserConfig = await response.text();
	assert.equal(browserConfig.includes(apiKey), false);
	assert.equal(JSON.parse(browserConfig).pageSize, 3);

	await server.close();
	const logger = server.context.logger;
	const finished = once(logger, "finish");
	logger.end();
	await finished;
	const log = await fs.readFile(path.join(directory, "server.log"), "utf8");
	assert.match(log, /\[info\] Configuration /);
	assert.equal(log.includes(apiKey), false);
});

test("arrêt 4173 : attend les stores avant LMDB malgré une erreur", { timeout: 10000 }, async(testContext) => {
	const directory = await fs.mkdtemp(path.join(tmpdir(), "filmotheque-close-"));
	let server;
	const finish = Promise.withResolvers();
	testContext.after(async() => {
		finish.resolve();
		await server?.close().catch(() => undefined);
		await fs.rm(directory, { recursive: true, force: true });
	});
	server = await startFixture(directory, { movieCount: 1 });
	const { moviesStore, usersStore, database } = server.context;
	const failure = new Error("Échec du nettoyage du catalogue");
	const entered = Promise.withResolvers();
	const closeDatabase = testContext.mock.method(database, "close");
	moviesStore.close = testContext.mock.fn(() => {
		throw failure;
	});
	usersStore.close = testContext.mock.fn(async() => {
		entered.resolve();
		await finish.promise;
		await usersStore.insert({
			name: "sortie", password: "test-sortie", description: "", sexe: "F",
		});
	});

	const closing = server.close();
	const rejected = assert.rejects(closing, error => error === failure);
	await entered.promise;
	assert.equal(server.server, null);
	assert.equal(server.close(), closing);
	assert.equal(closeDatabase.mock.callCount(), 0);
	finish.resolve();
	await rejected;
	assert.equal(moviesStore.close.mock.callCount(), 1);
	assert.equal(usersStore.close.mock.callCount(), 1);
	assert.equal(closeDatabase.mock.callCount(), 1);
});

test("échec d’initialisation : nettoie les stores et conserve les deux erreurs", async(testContext) => {
	const directory = await fs.mkdtemp(path.join(tmpdir(), "filmotheque-close-init-"));
	testContext.after(async() => fs.rm(directory, { recursive: true, force: true }));
	const server = await startFixture(directory, { movieCount: 1 });
	await server.close();
	const startupError = new Error("Échec de l’initialisation");
	const cleanupError = new Error("Échec du nettoyage des statistiques");
	testContext.mock.method(UsersStore.prototype, "initialize", async() => {
		throw startupError;
	});
	const closeStore = testContext.mock.method(StatisticsStore.prototype, "close", () => {
		throw cleanupError;
	});

	await assert.rejects(Server.createServerAndStart(path.join(directory, "configuration.json")), error => {
		assert.ok(error instanceof AggregateError);
		assert.equal(error.cause, startupError);
		assert.deepEqual(error.errors, [ startupError, cleanupError ]);
		return true;
	});
	assert.equal(closeStore.mock.callCount(), 1);
});
