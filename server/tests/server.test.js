import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { startFixture } from "../../www/tests/server.js";
import { Server } from "../server.js";
import { StatisticsStore } from "../stores/statistics.store.js";
import { UsersStore } from "../stores/users.store.js";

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
