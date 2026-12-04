import { STATUS_CODES } from "node:http";

const timeoutMs = 5000;
const releaseTypes = new Map([
	[ 1, { mode: "premiere", priority: 2 } ],
	[ 2, { mode: "limited_theatrical", priority: 1 } ],
	[ 3, { mode: "theatrical", priority: 0 } ],
	[ 4, { mode: "digital", priority: 1 } ],
	[ 5, { mode: "physical", priority: 1 } ],
	[ 6, { mode: "television", priority: 1 } ],
]);

export function sendMovieDetails({ moviesStore, configLoader }) {
	return async(request, response) => {
		response.set("Cache-Control", "no-store");
		const movie = moviesStore.get({ id: request.params.id });
		if (!movie) {
			return sendError(response, 404, "movie_not_found");
		}

		const apiKey = configLoader.getValue("tmdb.apiKey")?.trim();
		if (!apiKey || apiKey === "à définir") {
			return sendError(response, 503, "tmdb_not_configured");
		}

		const url = new URL(`https://api.themoviedb.org/3/movie/${encodeURIComponent(movie.themoviedb_id)}`);
		url.searchParams.set("language", "fr-FR");
		url.searchParams.set("append_to_response", "release_dates");
		url.searchParams.set("api_key", apiKey);

		return sendTmdbDetails(url, response);
	};
}

async function sendTmdbDetails(url, response) {
	const signal = AbortSignal.timeout(timeoutMs);
	let upstream, details;
	try {
		upstream = await fetch(url, {
			headers: { Accept: "application/json" }, redirect: "error", signal,
		});
		if (upstream.ok) {
			details = await upstream.json();
		}
	} catch {
		// L’URL et les erreurs distantes peuvent contenir la clé API.
		return signal.aborted ?
			sendError(response, 504, "tmdb_timeout") :
			sendError(response, 502, "tmdb_request_failed");
	}

	if (!upstream.ok) {
		upstream.body?.cancel().catch(() => undefined);
		return upstream.status === 404 ?
			sendError(response, 404, "tmdb_movie_not_found") :
			sendError(response, 502, "tmdb_request_failed");
	}
	if (!details || typeof details !== "object" || Array.isArray(details)) {
		return sendError(response, 502, "tmdb_request_failed");
	}
	return response.status(200).json(presentDetails(details));
}

function sendError(response, status, code) {
	return response.status(status).json({ status, error_description: STATUS_CODES[status], code });
}

function nonEmptyText(value) {
	return typeof value === "string" ? value.trim() || null : null;
}

function releaseDate(value) {
	const text = nonEmptyText(value);
	const date = /^(\d{4}-\d{2}-\d{2})(?=T|$)/.exec(text)?.[1];
	if (!date || date.startsWith("0000") || !Number.isFinite(Date.parse(text))) {
		return null;
	}
	// TMDB transmet un horodatage, mais la sortie correspond au jour indiqué.
	return new Date(date).getUTCDate() === Number(date.slice(-2)) ? date : null;
}

function selectFrenchRelease(results) {
	if (!Array.isArray(results)) {
		return null;
	}
	const frenchReleases = results
		.filter(country => country?.iso_3166_1 === "FR" && Array.isArray(country.release_dates))
		.flatMap(country => country.release_dates);

	const earliestByPriority = [];
	for (const release of frenchReleases) {
		const type = releaseTypes.get(release?.type);
		const date = releaseDate(release?.release_date);
		if (type && date) {
			const { mode, priority } = type;
			const earliest = earliestByPriority[priority];
			if (!earliest || date < earliest.date) {
				earliestByPriority[priority] = { date, mode };
			}
		}
	}
	return earliestByPriority.find(Boolean) ?? null;
}

function presentDetails(details) {
	const year = Number(/^(\d{4})-\d{2}-\d{2}$/.exec(nonEmptyText(details.release_date))?.[1]);
	const genres = Array.isArray(details.genres) ? details.genres : [];
	const poster = nonEmptyText(details.poster_path);
	const validPoster = /^\/[a-z\d_-]+\.(?:jpg|jpeg|png|webp)$/i.test(poster);
	const runtime = details.runtime;

	return {
		title: nonEmptyText(details.title),
		year: year > 0 ? year : null,
		french_release: selectFrenchRelease(details.release_dates?.results),
		runtime_minutes: Number.isSafeInteger(runtime) && runtime > 0 ? runtime : null,
		genres: genres.map(genre => nonEmptyText(genre?.name)).filter(Boolean),
		poster_url: validPoster ? `https://image.tmdb.org/t/p/w500${poster}` : null,
		synopsis: nonEmptyText(details.overview),
	};
}
