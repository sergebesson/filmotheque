// @ts-check
import { callApiBackend, getApiUrl } from "../common/call-api-backend.js";

/**
 * @typedef {{
 *   _id: string,
 *   title: string,
 *   file_name: string,
 *   date_added: string,
 *   size: number,
 *   themoviedb_id: string,
 *   allocine_id?: string,
 *   imdb_id?: string,
 * }} Movie
 */

/**
 * @typedef {{
 *   page: number,
 *   page_size: number,
 *   sort: "date-added",
 *   search?: string,
 * }} MovieQuery
 */

/**
 * @typedef {{
 *   page: number,
 *   page_size: number,
 *   total_pages: number,
 *   total_movies: number,
 *   movies: Movie[],
 * }} MoviePage
 */

/**
 * @typedef {{
 *   date: string,
 *   mode: "premiere" | "limited_theatrical" | "theatrical" | "digital" | "physical" | "television",
 *   certification: "TP" | "U" | "10" | "12" | "16" | "18" | null,
 * }} FrenchRelease
 */

/**
 * @typedef {{
 *   title: string | null,
 *   original_title: string | null,
 *   origin_country: string[],
 *   year: number | null,
 *   french_release: FrenchRelease | null,
 *   us_certification: "G" | "PG" | "PG-13" | "R" | "NC-17" | null,
 *   runtime_minutes: number | null,
 *   genres: string[],
 *   poster_url: string | null,
 *   trailer_url: string | null,
 *   vote_average: number | null,
 *   vote_count: number | null,
 *   synopsis: string | null,
 * }} MovieDetails
 */

export const movieService = {
	/** @param {MovieQuery} params */
	async getMovies(params) {
		const { data } = await callApiBackend({ path: "movies", params });
		return /** @type {MoviePage} */ (data);
	},
	/** @param {string} movieId */
	downloadUrl(movieId) {
		return getApiUrl(`movies/${movieId}/download`);
	},
	/** @param {string} movieId */
	streamUrl(movieId) {
		return getApiUrl(`movies/${movieId}/stream`);
	},
	/**
	 * @param {string} movieId
	 * @param {AbortSignal} [signal]
	 */
	async getDetails(movieId, signal) {
		const { data } = await callApiBackend({ path: `movies/${movieId}/details`, signal });
		return /** @type {MovieDetails} */ (data);
	},
	/** @param {string} movieId */
	async reportViewing(movieId) {
		// Le signal peut partir pendant la fermeture de la page.
		await callApiBackend({
			path: `movies/${movieId}/viewing`, method: "post", data: {}, keepalive: true,
		});
	},
};
