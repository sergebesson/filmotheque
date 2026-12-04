import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { startFixture } from "../../www/tests/server.js";

const origin = "http://localhost:4173";
const movieUrl = `${origin}/api/movies/72545`;
const headers = { Authorization: `Basic ${btoa("alice:test-alice")}` };
const localFetch = globalThis.fetch;
const apiKey = "fixture-cle-tmdb";

async function startMovieFixture(testContext, key) {
	const directory = await fs.mkdtemp(path.join(tmpdir(), "filmotheque-details-"));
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

	if (key === undefined) {
		delete process.env.TMDB_API_KEY;
	} else {
		process.env.TMDB_API_KEY = key;
	}
	server = await startFixture(directory, { movieCount: 1, logLevel: "debug" });
	return { server, directory };
}

async function assertError(response, status, code) {
	assert.equal(response.status, status);
	assert.equal(response.headers.get("Cache-Control"), "no-store");
	const body = await response.text();
	assert.equal(body.includes(apiKey), false);
	const error = JSON.parse(body);
	assert.equal(error.status, status);
	assert.equal(error.code, code);
}

test("fiche film HTTP 4173 : authentification, catalogue et réponses TMDB", { timeout: 20000 }, async(testContext) => {
	let reply = () => Response.json({
		title: "Les Veilleurs de brume",
		release_date: "2023-10-12",
		runtime: 102,
		genres: [ { id: 12, name: "Aventure" }, { id: 9648, name: "Mystère" } ],
		poster_path: "/affiche-test.jpg",
		overview: "Une cartographe revient dans sa vallée.",
		ignored: apiKey,
	});
	const upstream = testContext.mock.method(globalThis, "fetch", (url, options) => reply(options));
	const { server, directory } = await startMovieFixture(testContext, apiKey);
	const getDetails = () => localFetch(`${movieUrl}/details`, { headers });

	const anonymous = await localFetch(`${movieUrl}/details`);
	assert.equal(anonymous.status, 401);
	assert.match(anonymous.headers.get("WWW-Authenticate"), /^Basic/);
	assert.equal(await anonymous.text(), "");
	await assertError(await localFetch(`${origin}/api/movies/99999/details`, { headers }), 404, "movie_not_found");
	assert.equal(upstream.mock.callCount(), 0);

	const complete = await getDetails();
	assert.equal(complete.status, 200);
	assert.deepEqual(await complete.json(), {
		title: "Les Veilleurs de brume",
		year: 2023,
		runtime_minutes: 102,
		genres: [ "Aventure", "Mystère" ],
		poster_url: "https://image.tmdb.org/t/p/w500/affiche-test.jpg",
		synopsis: "Une cartographe revient dans sa vallée.",
	});
	assert.equal(upstream.mock.callCount(), 1);
	const [ url, options ] = upstream.mock.calls[0].arguments;
	assert.equal(url.origin, "https://api.themoviedb.org");
	assert.equal(url.pathname, "/3/movie/72545");
	assert.deepEqual([ ...url.searchParams ], [ [ "language", "fr-FR" ], [ "api_key", apiKey ] ]);
	assert.equal(options.redirect, "error");
	assert.deepEqual(options.headers, { Accept: "application/json" });

	reply = () => Response.json({
		title: null, release_date: "2023-10-12", runtime: 0, overview: "  ",
		poster_path: "//other.invalid/affiche.jpg",
		genres: [ null, { name: "" }, { name: 7 }, { name: " Aventure " } ],
	});
	const partial = await getDetails();
	assert.equal(partial.status, 200);
	assert.deepEqual(await partial.json(), {
		title: null, year: 2023, runtime_minutes: null, genres: [ "Aventure" ], poster_url: null, synopsis: null,
	});

	reply = () => Response.json({});
	const empty = await getDetails();
	assert.equal(empty.status, 200);
	assert.deepEqual(await empty.json(), {
		title: null, year: null, runtime_minutes: null,
		genres: [], poster_url: null, synopsis: null,
	});

	for (const status of [ 404, 401, 429, 500 ]) {
		reply = () => Response.json({ status_message: apiKey }, { status });
		const expected = status === 404 ?
			[ 404, "tmdb_movie_not_found" ] : [ 502, "tmdb_request_failed" ];
		await assertError(await getDetails(), ...expected);
	}
	for (const body of [ apiKey, "null", "[]" ]) {
		reply = () => new Response(body, { headers: { "Content-Type": "application/json" } });
		await assertError(await getDetails(), 502, "tmdb_request_failed");
	}
	reply = () => {
		throw new Error(`Échec réseau pour api_key=${apiKey}`);
	};
	await assertError(await getDetails(), 502, "tmdb_request_failed");

	reply = ({ signal }) => new Response(new ReadableStream({
		start(controller) {
			signal.addEventListener("abort", () => controller.error(signal.reason), { once: true });
		},
	}));
	await assertError(await getDetails(), 504, "tmdb_timeout");

	await server.close();
	const logger = server.context.logger;
	const finished = once(logger, "finish");
	logger.end();
	await finished;
	const log = await fs.readFile(path.join(directory, "server.log"), "utf8");
	assert.match(log, /\[info\] Configuration /);
	assert.equal(log.includes(apiKey), false);
});

test("fiche film HTTP 4173 : la clé est facultative", { timeout: 15000 }, async(testContext) => {
	const upstream = testContext.mock.method(globalThis, "fetch", () => {
		throw new Error("Appel TMDB inattendu");
	});
	for (const [ label, key ] of [
		[ "valeur par défaut", undefined ],
		[ "clé vide", "" ],
		[ "repère entouré d’espaces", " à définir " ],
	]) {
		await testContext.test(label, async(subtest) => {
			await startMovieFixture(subtest, key);
			await assertError(await localFetch(`${movieUrl}/details`, { headers }), 503, "tmdb_not_configured");
			const list = await localFetch(`${origin}/api/movies?page_size=1`, { headers });
			assert.equal(list.status, 200);
			assert.equal((await list.json()).total_movies, 1);
			const stream = await localFetch(`${movieUrl}/stream`, { headers });
			assert.equal(stream.status, 200);
			assert.equal(await stream.text(), "Contenu de test");
		});
	}
	assert.equal(upstream.mock.callCount(), 0);
});
