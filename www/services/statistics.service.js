// @ts-check
import { callApiBackend } from "../common/call-api-backend.js";

/** @typedef {{downloads: number, viewings: number}} Counters */

/**
 * @typedef {{
 *   movies: Counters & {total: number, themoviedb_id: string, title: string},
 *   users: Counters & {total: number, name: string, pseudo: string},
 * }} StatisticsRows
 */

/**
 * @template {keyof StatisticsRows} K
 * @typedef {{
 *   page: number,
 *   page_size: number,
 *   total_pages: number,
 * } & Record<K, StatisticsRows[K][]>} StatisticsPage
 */

export const statisticsService = {
	/**
	 * @template {keyof StatisticsRows} K
	 * @param {K} collection
	 * @param {{page: number, page_size: number}} params
	 */
	async getStatistics(collection, params) {
		const { data } = await callApiBackend({ path: `statistics/${collection}`, params });
		return /** @type {StatisticsPage<K>} */ (data);
	},
	/**
	 * @param {string} movieId
	 * @param {AbortSignal} [signal]
	 */
	async getMovieStatistics(movieId, signal) {
		const { data } = await callApiBackend({ path: `statistics/movies/${movieId}`, signal });
		return /** @type {Counters} */ (data);
	},
};
