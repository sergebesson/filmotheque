/* eslint-disable no-sync */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { get } from "node:http";
import { once } from "node:events";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { startFixture } from "../../www/tests/server.js";
import { Server } from "../server.js";
import { Database } from "../services/database.js";
import { MoviesStore } from "../stores/movies.store.js";
import { StatisticsStore } from "../stores/statistics.store.js";
import { UsersStore } from "../stores/users.store.js";

const zero = { downloads: 0, viewings: 0 };
const day = 24 * 60 * 60 * 1000;
const authorize = ({ name, password }) => ({ Authorization: `Basic ${btoa(`${name}:${password}`)}` });

async function fixture(testContext) {
	const directory = await fs.mkdtemp(path.join(tmpdir(), "filmotheque-statistics-"));
	const context = {
		directory,
		configLoader: { getValue: key => key === "statistics.viewingWindowDays" ? 30 : directory },
		logger: { log: testContext.mock.fn() },
		async open() {
			this.database = await Database.open(this);
			this.moviesStore = new MoviesStore(this);
			this.statisticsStore = new StatisticsStore(this);
			this.usersStore = new UsersStore(this);
		},
	};
	testContext.after(async() => {
		context.statisticsStore?.close();
		await context.database?.close();
		await fs.rm(directory, { recursive: true, force: true });
	});
	await context.open();
	return context;
}

test("statistiques : zéros initiaux, redémarrage, réimport et recréation de compte", async(testContext) => {
	const context = await fixture(testContext);
	const directory = path.join(context.directory, "films");
	const originalFile = path.join(directory, "Film original (2024) Dra @123@.mp4");
	const renamedFile = path.join(directory, "Film renommé (2024) Dra @123@.mp4");
	const tmdbId = "123";
	const profile = { name: "lectrice", password: "mot-de-passe", sexe: "F", description: "" };
	await fs.mkdir(directory);
	await fs.writeFile(originalFile, "fixture");
	await context.moviesStore.importMovies({ directory });
	await context.usersStore.insert(profile);
	const uuid = context.usersStore.authenticate(profile);
	assert.ok(uuid);
	assert.ok(context.moviesStore.get({ id: tmdbId }));
	assert.deepEqual(context.statisticsStore.getMovieTotals({ tmdbId }), zero);
	assert.deepEqual(context.statisticsStore.getUserTotals({ uuid }), zero);
	assert.equal(context.database.movieTotals.getCount(), 0);
	assert.equal(context.database.userTotals.getCount(), 0);

	await context.statisticsStore.increment({ tmdbId, uuid, counter: "downloads" });
	await context.statisticsStore.increment({ tmdbId, uuid, counter: "viewings" });
	await context.database.close();
	await context.open();
	const expected = { downloads: 1, viewings: 1 };
	assert.deepEqual(context.statisticsStore.getMovieTotals({ tmdbId }), expected);
	assert.deepEqual(context.statisticsStore.getUserTotals({ uuid }), expected);

	await fs.rename(originalFile, renamedFile);
	await context.moviesStore.importMovies({ directory });
	assert.equal(context.moviesStore.get({ id: tmdbId }).title, "Film renommé");
	assert.deepEqual(context.statisticsStore.getMovieTotals({ tmdbId }), expected);

	await context.usersStore.delete({ name: profile.name });
	await context.usersStore.insert(profile);
	const newUuid = context.usersStore.authenticate(profile);
	assert.ok(newUuid);
	assert.notEqual(newUuid, uuid);
	assert.deepEqual(context.statisticsStore.getUserTotals({ uuid: newUuid }), zero);
	assert.deepEqual(context.statisticsStore.getUserTotals({ uuid }), expected);
	assert.equal(context.logger.log.mock.callCount(), 0);
});

test("statistiques : incréments simultanés et contenu des deux bases", async(testContext) => {
	const { statisticsStore, database } = await fixture(testContext);
	const uuid = randomUUID();
	const otherUuid = randomUUID();
	const requests = Array.from({ length: 60 }, () => [
		statisticsStore.increment({ tmdbId: "123", uuid, counter: "downloads" }),
		statisticsStore.increment({ tmdbId: "123", uuid: otherUuid, counter: "viewings" }),
		statisticsStore.increment({ tmdbId: "456", uuid, counter: "viewings" }),
	]);
	await Promise.all(requests.flat());
	assert.deepEqual(new Map(Array.from(database.movieTotals.getRange(), ({ key, value }) =>
		[ key, value ])), new Map([
		[ "123", { downloads: 60, viewings: 60 } ],
		[ "456", { downloads: 0, viewings: 60 } ],
	]));
	assert.deepEqual(new Map(Array.from(database.userTotals.getRange(), ({ key, value }) =>
		[ key, value ])), new Map([
		[ uuid, { downloads: 60, viewings: 60 } ],
		[ otherUuid, { downloads: 0, viewings: 60 } ],
	]));
});

test("statistiques : annulation des deux écritures en cas d’échec", async(testContext) => {
	const { statisticsStore, database } = await fixture(testContext);
	const tmdbId = "123";
	const uuid = randomUUID();
	const increment = () => statisticsStore.increment({ tmdbId, uuid, counter: "downloads" });
	await increment();
	const put = database.userTotals.putSync.bind(database.userTotals);
	const failure = testContext.mock.method(database.userTotals, "putSync", (...args) => {
		put(...args);
		throw new Error("statistics-write-failed");
	});
	await assert.rejects(increment(), /statistics-write-failed/);
	failure.mock.restore();
	const expected = { downloads: 1, viewings: 0 };
	assert.deepEqual(statisticsStore.getMovieTotals({ tmdbId }), expected);
	assert.deepEqual(statisticsStore.getUserTotals({ uuid }), expected);
});

test("statistiques : seuls les téléchargements complets comptent", { timeout: 10000 }, async(testContext) => {
	const directory = await fs.mkdtemp(path.join(tmpdir(), "filmotheque-downloads-"));
	let server;
	testContext.after(async() => {
		await server?.close();
		await fs.rm(directory, { recursive: true, force: true });
	});
	server = await startFixture(directory, { movieCount: 1 });
	const { statisticsStore, usersStore, database } = server.context;
	const tmdbId = "72545";
	const profile = { name: "alice", password: "test-alice" };
	const uuid = usersStore.authenticate(profile);
	assert.ok(uuid);
	const url = `http://localhost:4173/api/movies/${tmdbId}/download`;
	const headers = { Authorization: `Basic ${btoa(`${profile.name}:${profile.password}`)}` };
	const file = path.join(directory, "Film de test 01.avi");

	const assertTotals = (downloads) => {
		const expected = { downloads, viewings: 0 };
		assert.deepEqual(statisticsStore.getMovieTotals({ tmdbId }), expected);
		assert.deepEqual(statisticsStore.getUserTotals({ uuid }), expected);
	};
	assertTotals(0);

	const complete = await fetch(url, { headers });
	assert.equal(complete.status, 200);
	assert.equal(await complete.text(), "Contenu de test");
	assertTotals(1);

	const partial = await fetch(url, { headers: { ...headers, Range: "bytes=0-3" } });
	assert.equal(partial.status, 206);
	assert.equal(await partial.text(), "Cont");
	assertTotals(1);

	const fullRange = await fetch(url, { headers: { ...headers, Range: "bytes=0-" } });
	assert.equal(fullRange.status, 206);
	assert.equal(await fullRange.text(), "Contenu de test");
	assertTotals(2);

	await fs.truncate(file, 32 * 1024 * 1024);
	const closed = new Promise((resolve) => {
		server.server.prependOnceListener("request", (request, response) => {
			response.once("close", () => resolve(response.writableFinished));
		});
	});
	const [ incoming ] = await once(get(url, { headers }), "response");
	assert.equal(incoming.statusCode, 200);
	await once(incoming, "data");
	incoming.destroy();
	assert.equal(await closed, false);
	assertTotals(2);

	await fs.unlink(file);
	const missing = await fetch(url, { headers });
	assert.equal(missing.status, 404);
	assert.equal(missing.headers.get("content-disposition"), null);
	assert.deepEqual(await missing.json(), { status: 404, error_description: "Not Found" });
	assertTotals(2);

	const value = { downloads: 2, viewings: 0 };
	assert.deepEqual(Array.from(database.movieTotals.getRange()), [ { key: tmdbId, value } ]);
	assert.deepEqual(Array.from(database.userTotals.getRange()), [ { key: uuid, value } ]);
});

test("statistiques : fenêtre par film et compte, expiration et redémarrage", { timeout: 10000 }, async(testContext) => {
	const directory = await fs.mkdtemp(path.join(tmpdir(), "filmotheque-viewings-"));
	let server;
	testContext.after(async() => {
		await server?.close();
		await fs.rm(directory, { recursive: true, force: true });
	});
	server = await startFixture(directory);
	const profile = { name: "alice", password: "test-alice" };
	const otherProfile = { name: "bruno", password: "test-bruno" };
	const uuid = server.context.usersStore.authenticate(profile);
	const otherUuid = server.context.usersStore.authenticate(otherProfile);
	const origin = "http://localhost:4173";
	const tmdbId = "72566";
	const otherTmdbId = "72567";
	const movieUrl = `${origin}/api/movies/${tmdbId}`;
	const headers = authorize(profile);
	const signal = async({ id = tmdbId, credentials = headers, body = "{}" } = {}) => {
		const response = await fetch(`${origin}/api/movies/${id}/viewing`, {
			method: "POST",
			headers: { ...credentials, "Content-Type": "application/json" },
			body,
		});
		await response.text();
		return response.status;
	};
	const totals = viewings => ({ downloads: 0, viewings });
	const assertTotals = (movieViewings, accountViewings) => {
		const { statisticsStore } = server.context;
		assert.deepEqual(statisticsStore.getMovieTotals({ tmdbId }), totals(movieViewings));
		assert.deepEqual(statisticsStore.getUserTotals({ uuid }), totals(accountViewings));
	};
	const requestRanges = async() => {
		for (const Range of [ "bytes=0-63", "bytes=-64" ]) {
			const response = await fetch(`${movieUrl}/stream`, { headers: { ...headers, Range } });
			assert.equal(response.status, 206);
			assert.equal((await response.arrayBuffer()).byteLength, 64);
		}
	};

	let now = 0;
	testContext.mock.method(performance, "now", () => now);
	await requestRanges();
	assert.equal(await signal({ credentials: {} }), 401);
	assert.equal(await signal({ id: "absent" }), 404);
	assert.equal(await signal({ body: JSON.stringify({ uuid: "autre-compte" }) }), 400);
	assertTotals(0, 0);

	assert.deepEqual(await Promise.all([ signal(), signal() ]), [ 204, 204 ]);
	await requestRanges();
	assert.equal(await signal(), 204);
	assertTotals(1, 1);
	const restarted = Promise.withResolvers();
	const start = server.start.bind(server);
	const restart = testContext.mock.method(server, "start", () => {
		const starting = start();
		restarted.resolve(starting);
		return starting;
	});
	process.kill(process.pid, "SIGUSR1");
	await restarted.promise;
	restart.mock.restore();
	assert.equal(await signal(), 204);
	assertTotals(1, 1);
	assert.equal(await signal({ credentials: authorize(otherProfile) }), 204);
	assert.equal(await signal({ id: otherTmdbId }), 204);
	assertTotals(2, 2);

	now = 20 * day;
	assert.equal(await signal(), 204);
	now = (30 * day) - 1;
	assert.equal(await signal(), 204);
	assertTotals(2, 2);
	now = 30 * day;
	assert.deepEqual(await Promise.all([ signal(), signal() ]), [ 204, 204 ]);
	assertTotals(3, 3);
	const { database } = server.context;
	const storedTotals = store => new Map(Array.from(store.getRange(),
		({ key, value }) => [ key, value ]));
	assert.deepEqual(storedTotals(database.movieTotals), new Map([
		[ tmdbId, totals(3) ], [ otherTmdbId, totals(1) ],
	]));
	assert.deepEqual(storedTotals(database.userTotals), new Map([
		[ uuid, totals(3) ], [ otherUuid, totals(1) ],
	]));

	await server.close();
	const initialConfig = path.join(directory, "configuration.json");
	const configFile = path.join(directory, "configuration-2-jours.json");
	const config = JSON.parse(await fs.readFile(initialConfig, "utf8"));
	config.statistics = { viewingWindowDays: 2 };
	await fs.writeFile(configFile, JSON.stringify(config));
	server = await Server.createServerAndStart(configFile);
	assertTotals(3, 3);
	assert.equal(await signal(), 204);
	assertTotals(4, 4);
	now = (32 * day) - 1;
	assert.equal(await signal(), 204);
	assertTotals(4, 4);
	now = 32 * day;
	assert.equal(await signal(), 204);
	assertTotals(5, 5);
	assert.doesNotMatch(await fs.readFile(path.join(directory, "server.log"), "utf8"),
		new RegExp(`alice|bruno|${uuid}|${otherUuid}|${tmdbId}|${otherTmdbId}`));
});

test("statistiques HTTP 4173 : listes paginées, tri et accès administrateur", { timeout: 10000 }, async(testContext) => {
	const directory = await fs.mkdtemp(path.join(tmpdir(), "filmotheque-admin-statistics-"));
	let server;
	testContext.after(async() => {
		await server?.close();
		await fs.rm(directory, { recursive: true, force: true });
	});
	server = await startFixture(directory, {
		movieCount: 4,
		selectUsers: users => users.map(user => user.name === "serge" ? user : { ...user, pseudo: "Cinéphile" }),
	});
	const { database, usersStore } = server.context;
	const firstTitle = "Avant les autres films";
	await database.movies.put("72548", { ...database.movies.get("72548"), title: firstTitle });
	const origin = "http://localhost:4173/api";
	const admin = authorize({ name: "serge", password: "test-admin" });
	const reader = authorize({ name: "alice", password: "test-alice" });
	const otherProfile = { name: "bruno", password: "test-bruno", pseudo: "Cinéphile", sexe: "M", description: "" };
	const otherReader = authorize(otherProfile);
	const getTotals = (route, headers) => fetch(`${origin}/statistics/${route}`, { headers });
	const getUser = (name, headers = admin) => fetch(`${origin}/users/${name}`, { headers });
	const movie = (number, downloads = 0, viewings = 0) => ({
		themoviedb_id: String(72544 + number), title: number === 4 ? firstTitle : `Film de test 0${number}`,
		downloads, viewings, total: downloads + viewings,
	});
	const account = (name, downloads = 0, viewings = 0) => ({
		name, pseudo: name === "serge" ? "Administrateur" : "Cinéphile", downloads, viewings, total: downloads + viewings,
	});
	const assertPage = async(collection, { items, count, page = 1, pageSize }) => {
		const query = pageSize === undefined ? "" : `?page=${page}&page_size=${pageSize}`;
		const response = await getTotals(`${collection}${query}`, admin);
		assert.equal(response.status, 200);
		assert.equal(response.headers.get("cache-control"), "no-store");
		const limit = pageSize ?? 20;
		assert.deepEqual(await response.json(), {
			page, page_size: limit, total_pages: Math.ceil(count / limit), [`total_${collection}`]: count, [collection]: items,
		});
	};
	const assertUserTotals = async({ name, downloads, viewings }) => {
		const response = await getUser(name);
		assert.equal(response.status, 200);
		assert.equal(response.headers.get("cache-control"), "no-store");
		const detail = await response.json();
		assert.equal(detail.name, name);
		assert.deepEqual(detail.statistics, { downloads, viewings });
	};
	const assertMovieTotals = async(id, expected, headers = admin) => {
		const response = await getTotals(`movies/${id}`, headers);
		assert.equal(response.status, 200);
		assert.equal(response.headers.get("cache-control"), "no-store");
		assert.deepEqual(await response.json(), expected);
	};

	await assertPage("movies", { items: [ movie(4), movie(1), movie(2), movie(3) ], count: 4 });
	await assertPage("users", { items: [ account("serge"), account("alice"), account("bruno") ], count: 3 });
	await assertMovieTotals("72547", zero, reader);
	const download = await fetch(`${origin}/movies/72547/download`, { headers: reader });
	assert.equal(download.status, 200);
	assert.equal(await download.text(), "Contenu de test");
	for (const [ id, credentials ] of [ [ "72547", reader ], [ "72546", otherReader ] ]) {
		const viewing = await fetch(`${origin}/movies/${id}/viewing`, {
			method: "POST", headers: { ...credentials, "Content-Type": "application/json" }, body: "{}",
		});
		assert.equal(viewing.status, 204);
	}
	await assertPage("movies", { items: [ movie(3, 1, 1), movie(2, 0, 1) ], count: 4, pageSize: 2 });
	await assertPage("movies", { items: [ movie(4), movie(1) ], count: 4, page: 2, pageSize: 2 });
	await assertMovieTotals("72547", { downloads: 1, viewings: 1 });
	await assertMovieTotals("72547", { downloads: 1, viewings: 1 }, reader);
	await assertMovieTotals("72546", { downloads: 0, viewings: 1 });
	const missingMovie = await getTotals("movies/99999", admin);
	assert.equal(missingMovie.status, 404);
	assert.deepEqual(await missingMovie.json(), { status: 404, error_description: "Not Found" });
	const anonymousMovie = await getTotals("movies/72547");
	assert.equal(anonymousMovie.status, 401);
	assert.equal(await anonymousMovie.text(), "");
	await assertPage("users", { items: [ account("alice", 1, 1), account("bruno", 0, 1) ], count: 3, pageSize: 2 });
	await assertPage("users", { items: [ account("serge") ], count: 3, page: 2, pageSize: 2 });
	await assertUserTotals(account("alice", 1, 1));
	await assertUserTotals(account("bruno", 0, 1));
	assert.equal((await getUser("alice", reader)).status, 401);

	await usersStore.delete({ name: otherProfile.name });
	await assertPage("users", { items: [ account("alice", 1, 1), account("serge") ], count: 2 });
	assert.equal((await getUser(otherProfile.name)).status, 404);
	await usersStore.insert(otherProfile);
	await assertPage("users", { items: [ account("alice", 1, 1), account("serge"), account("bruno") ], count: 3 });
	await assertUserTotals(account("bruno"));

	const me = await fetch(`${origin}/users/me`, { headers: reader });
	assert.equal(me.status, 200);
	const profile = await me.json();
	assert.equal(profile.is_admin, false);
	assert.equal(Object.hasOwn(profile, "statistics"), false);
	for (const [ collection, count ] of [ [ "movies", 4 ], [ "users", 3 ] ]) {
		await assertPage(collection, { items: [], count, page: 3, pageSize: 2 });
		const invalid = await getTotals(`${collection}?page_size=0`, admin);
		assert.equal(invalid.status, 400);
		await invalid.json();
		const denied = await getTotals(collection, reader);
		assert.equal(denied.status, 401);
		assert.deepEqual(await denied.json(), { status: 401, error_description: "Unauthorized" });
		const anonymous = await getTotals(collection);
		assert.equal(anonymous.status, 401);
		assert.equal(await anonymous.text(), "");
	}
});

test("statistiques HTTP 4173 : parcours de deux comptes et confidentialité", { timeout: 10000 }, async(testContext) => {
	const directory = await fs.mkdtemp(path.join(tmpdir(), "filmotheque-statistics-privacy-"));
	let server;
	testContext.after(async() => {
		await server?.close();
		await fs.rm(directory, { recursive: true, force: true });
	});
	server = await startFixture(directory, { movieCount: 22, logLevel: "debug" });
	const { configLoader, database, logger, usersStore } = server.context;
	const tmdbId = "72566";
	const title = "Film de test 22";
	const alice = { name: "alice", password: "test-alice" };
	const bruno = { name: "bruno", password: "test-bruno" };
	const aliceUuid = usersStore.authenticate(alice);
	const brunoUuid = usersStore.authenticate(bruno);
	assert.ok(aliceUuid && brunoUuid);
	const snapshot = ({ root, movies, users, usersByLogin }) => {
		assert.deepEqual(Array.from(root.getKeys()), [
			"movieTotals", "movies", "userTotals", "users", "usersByLogin",
		]);
		return {
			movies: Array.from(movies.getRange()),
			users: Array.from(users.getRange()),
			usersByLogin: Array.from(usersByLogin.getRange()),
		};
	};
	const initial = snapshot(database);
	const origin = "http://localhost:4173/api";
	const movieUrl = `${origin}/movies/${tmdbId}`;
	const admin = authorize({ name: "serge", password: "test-admin" });
	const assertTotals = async(movie, accountA, accountB) => {
		const [ films, users, detailA, detailB ] = await Promise.all([
			"statistics/movies?page_size=24", "statistics/users", "users/alice", "users/bruno",
		].map(async route => {
			const response = await fetch(`${origin}/${route}`, { headers: admin });
			assert.equal(response.status, 200);
			return response.json();
		}));
		const withTotal = ({ downloads, viewings }) => ({
			downloads, viewings, total: downloads + viewings,
		});
		assert.deepEqual(films.movies.find(film => film.themoviedb_id === tmdbId), {
			themoviedb_id: tmdbId, title, ...withTotal(movie),
		});
		assert.deepEqual(users.users.find(user => user.name === alice.name), {
			name: alice.name, pseudo: "Alice", ...withTotal(accountA),
		});
		assert.deepEqual(users.users.find(user => user.name === bruno.name), {
			name: bruno.name, pseudo: "Bruno", ...withTotal(accountB),
		});
		assert.deepEqual(detailA.statistics, accountA);
		assert.deepEqual(detailB.statistics, accountB);
	};
	const watch = async profile => {
		const headers = authorize(profile);
		const media = await fetch(`${movieUrl}/stream`, { headers: { ...headers, Range: "bytes=0-63" } });
		assert.equal(media.status, 206);
		assert.equal((await media.arrayBuffer()).byteLength, 64);
		const viewing = await fetch(`${movieUrl}/viewing`, {
			method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: "{}",
		});
		assert.equal(viewing.status, 204);
	};
	let now = 0;
	testContext.mock.method(performance, "now", () => now);
	await assertTotals(zero, zero, zero);
	const original = await fs.readFile(path.join(directory, `${title}.webm`));
	for (let index = 0; index < 2; index++) {
		const download = await fetch(`${movieUrl}/download`, { headers: authorize(alice) });
		assert.equal(download.status, 200);
		assert.deepEqual(Buffer.from(await download.arrayBuffer()), original);
	}
	await watch(alice);
	await watch(alice);
	await watch(bruno);
	const brunoTotals = { downloads: 0, viewings: 1 };
	await assertTotals({ downloads: 2, viewings: 2 }, { downloads: 2, viewings: 1 }, brunoTotals);

	now = 30 * day;
	await watch(alice);
	const movieTotals = { downloads: 2, viewings: 3 };
	const aliceTotals = { downloads: 2, viewings: 2 };
	await assertTotals(movieTotals, aliceTotals, brunoTotals);

	await server.close();
	const finished = once(logger, "finish");
	logger.end();
	await finished;
	const persisted = await Database.open({ configLoader });
	try {
		assert.deepEqual(snapshot(persisted), initial);
		assert.deepEqual(Array.from(persisted.movieTotals.getRange()), [
			{ key: tmdbId, value: movieTotals },
		]);
		const userTotals = new Map(Array.from(persisted.userTotals.getRange(),
			({ key, value }) => [ key, value ]));
		assert.deepEqual(userTotals, new Map([
			[ aliceUuid, aliceTotals ], [ brunoUuid, brunoTotals ],
		]));
	} finally {
		await persisted.close();
	}
	const logs = await fs.readFile(path.join(directory, "server.log"), "utf8");
	assert.equal((logs.match(/\[debug\] Movie download completed:/g) ?? []).length, 2);
	const film = new RegExp(`${tmdbId}|${title}`, "i");
	const account = new RegExp(`\\b(?:alice|bruno|${aliceUuid}|${brunoUuid})\\b`, "i");
	assert.ok(logs.split("\n").every(line => !film.test(line) || !account.test(line)),
		"Le journal lie un compte de test au film");
	assert.doesNotMatch(logs, /\b[a-f0-9]{64}\b/i, "Le journal contient une clé de déduplication possible");
});
