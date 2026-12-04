import { STATUS_CODES } from "node:http";

const timeoutMs = 5000;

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

function presentDetails(details) {
	const year = Number(/^(\d{4})-\d{2}-\d{2}$/.exec(nonEmptyText(details.release_date))?.[1]);
	const genres = Array.isArray(details.genres) ? details.genres : [];
	const poster = nonEmptyText(details.poster_path);
	const validPoster = /^\/[a-z\d_-]+\.(?:jpg|jpeg|png|webp)$/i.test(poster);
	const runtime = details.runtime;

	return {
		title: nonEmptyText(details.title),
		year: year > 0 ? year : null,
		runtime_minutes: Number.isSafeInteger(runtime) && runtime > 0 ? runtime : null,
		genres: genres.map(genre => nonEmptyText(genre?.name)).filter(Boolean),
		poster_url: validPoster ? `https://image.tmdb.org/t/p/w500${poster}` : null,
		synopsis: nonEmptyText(details.overview),
	};
}
