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
	let server;
	testContext.after(async() => {
		await server?.close();
		await fs.rm(directory, { recursive: true, force: true });
	});

	server = await startFixture(directory, { movieCount: 1, logLevel: "debug", tmdbApiKey: key });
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
		original_title: " The Mist Watchers ",
		origin_country: [ " ca ", "GB", "US", "CA", null, 123, "USA", "" ],
		release_date: "2023-10-12",
		release_dates: { results: [
			{ iso_3166_1: "US", release_dates: [ { type: 3, release_date: "2023-09-10T00:00:00.000Z", certification: "PG-13" } ] },
			{ iso_3166_1: "FR", release_dates: [
				{ type: 4, release_date: "2026-11-18T00:00:00.000Z", certification: "U" },
				{ type: 3, release_date: "2027-01-13T00:00:00.000Z", certification: "16" },
				{ type: 3, release_date: "2026-12-16T00:00:00.000Z", certification: " 12 " },
				{ type: 3, release_date: "2026-02-30T00:00:00.000Z" },
				{ type: 1, release_date: "2026-10-14T00:00:00.000Z" },
			] },
		] },
		runtime: 102,
		genres: [ { id: 12, name: "Aventure" }, { id: 9648, name: "Mystère" } ],
		poster_path: "/affiche-test.jpg",
		vote_average: 7.82,
		vote_count: 1284,
		videos: { results: [
			{ iso_639_1: "fr", type: "Trailer", site: "YouTube", key: "fan-trailer", official: false },
			{ iso_639_1: "en", type: "Trailer", site: "YouTube", key: "english-key", official: true },
			{ iso_639_1: "fr", type: "Teaser", site: "YouTube", key: "teaser-test", official: true },
			{ iso_639_1: "fr", type: "Trailer", site: "YouTube", key: "abcdefghijk&feature", official: true },
			{ iso_639_1: "fr", iso_3166_1: "CA", type: "Trailer", site: "YouTube", key: "Fr_Off-Test", official: true },
			{ iso_639_1: "fr", type: "Trailer", site: "Vimeo", key: "123456789", official: true },
		] },
		popularity: 42.6,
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
		original_title: "The Mist Watchers",
		origin_country: [ "CA", "GB", "US" ],
		year: 2023,
		french_release: { date: "2026-12-16", mode: "theatrical", certification: "12" },
		us_certification: null,
		runtime_minutes: 102,
		genres: [ "Aventure", "Mystère" ],
		poster_url: "https://image.tmdb.org/t/p/w500/affiche-test.jpg",
		trailer_url: "https://www.youtube.com/watch?v=Fr_Off-Test",
		vote_average: 7.82,
		vote_count: 1284,
		synopsis: "Une cartographe revient dans sa vallée.",
	});
	assert.equal(upstream.mock.callCount(), 1);
	const [ url, options ] = upstream.mock.calls[0].arguments;
	assert.equal(url.origin, "https://api.themoviedb.org");
	assert.equal(url.pathname, "/3/movie/72545");
	assert.deepEqual([ ...url.searchParams ], [
		[ "language", "fr-FR" ], [ "append_to_response", "release_dates,videos" ], [ "api_key", apiKey ],
	]);
	assert.equal(options.redirect, "error");
	assert.deepEqual(options.headers, { Accept: "application/json" });

	reply = () => Response.json({
		title: null, release_date: "2023-10-12", runtime: 0, overview: "  ",
		original_title: "  ", origin_country: "CA",
		poster_path: "//other.invalid/affiche.jpg",
		vote_average: 10.1,
		vote_count: -1,
		genres: [ null, { name: "" }, { name: 7 }, { name: " Aventure " } ],
		release_dates: { results: [
			{ iso_3166_1: "CA", release_dates: [ { type: 3, release_date: "2023-10-12", certification: "G" } ] },
		] },
	});
	const partial = await getDetails();
	assert.equal(partial.status, 200);
	assert.deepEqual(await partial.json(), {
		title: null, original_title: null, origin_country: [],
		year: 2023, french_release: null, us_certification: null,
		runtime_minutes: null, genres: [ "Aventure" ], poster_url: null, synopsis: null,
		vote_average: null, vote_count: null, trailer_url: null,
	});

	reply = () => Response.json({});
	const empty = await getDetails();
	assert.equal(empty.status, 200);
	assert.deepEqual(await empty.json(), {
		title: null, original_title: null, origin_country: [],
		year: null, french_release: null, us_certification: null,
		runtime_minutes: null, genres: [], poster_url: null, synopsis: null,
		vote_average: null, vote_count: null, trailer_url: null,
	});

	const video = { iso_639_1: "fr", type: "Trailer", site: "Vimeo", key: "123456789", official: false };
	for (const [ results, expected ] of [
		[ [ null, { ...video, type: "Teaser" }, { ...video, site: "Inconnu" }, { ...video, key: "../123456789" },
			{ ...video, iso_639_1: "en" }, { ...video, key: 123456789 } ], null ],
		[ [ video, { ...video, key: "987654321" } ], "https://vimeo.com/123456789" ],
		[ { ...video }, null ],
	]) {
		reply = () => Response.json({ videos: { results } });
		const result = await getDetails();
		assert.equal(result.status, 200);
		assert.equal((await result.json()).trailer_url, expected);
	}

	reply = () => Response.json({ vote_average: 0, vote_count: 0 });
	const unrated = await getDetails();
	assert.equal(unrated.status, 200);
	const unratedDetails = await unrated.json();
	assert.equal(unratedDetails.vote_average, 0);
	assert.equal(unratedDetails.vote_count, 0);

	for (const [ candidates, expected ] of [
		[ [ [ 2, "2026-12-16" ], [ 4, "2026-12-09" ], [ 5, "2026-12-30" ], [ 6, "2027-01-06" ],
			[ 1, "2026-11-18", "16" ], [ 3, null ] ], { date: "2026-12-09", mode: "digital", certification: null } ],
		[ [ [ 2, "2026-12-16", "  " ] ], { date: "2026-12-16", mode: "limited_theatrical", certification: null } ],
		[ [ [ 3, "2026-12-16", "TP" ] ], { date: "2026-12-16", mode: "theatrical", certification: "TP" } ],
		[ [ [ 5, "2026-12-16", "NR" ] ], { date: "2026-12-16", mode: "physical", certification: null } ],
		[ [ [ 6, "2026-12-16", "10" ] ], { date: "2026-12-16", mode: "television", certification: "10" } ],
		[ [ [ 1, "2026-12-16" ], [ 1, "2026-11-18T00:00:00+01:00" ] ],
			{ date: "2026-11-18", mode: "premiere", certification: null } ],
		[ [ [ 3, "" ], [ 1, "2026-12-16Tinvalide" ], [ 7, "2026-12-16" ] ], null ],
	]) {
		reply = () => Response.json({
			release_dates: { results: [ {
				iso_3166_1: "FR",
				release_dates: candidates.map(([ type, date, certification ]) => ({
					type, release_date: date, certification,
				})),
			} ] },
		});
		const result = await getDetails();
		assert.equal(result.status, 200);
		assert.deepEqual((await result.json()).french_release, expected);
	}

	reply = () => Response.json({
		release_dates: { results: [
			{ iso_3166_1: "FR", release_dates: [ { type: 3, release_date: "2026-12-16" } ] },
			{ iso_3166_1: "CA", release_dates: [ { type: 3, release_date: "2026-10-12", certification: "PG" } ] },
			{ iso_3166_1: "US", release_dates: [
				{ type: 3, release_date: "2026-11-18", certification: "NR" },
				{ type: 4, release_date: "2026-11-25", certification: "PG" },
				{ type: 3, release_date: "2027-01-13", certification: " R " },
				{ type: 3, release_date: "2027-01-20", certification: "NC-17" },
			] },
		] },
	});
	const fallback = await getDetails();
	assert.equal(fallback.status, 200);
	const fallbackDetails = await fallback.json();
	assert.deepEqual(fallbackDetails.french_release, { date: "2026-12-16", mode: "theatrical", certification: null });
	assert.equal(fallbackDetails.us_certification, "R");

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
