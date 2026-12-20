// @ts-check
import { callApiBackend, getApiUrl } from "../common/call-api-backend.js";

/** @typedef {{pageSize?: number}} Configuration */
/** @typedef {{version: string, number_of_movies: number, flash?: string}} Infos */

export const applicationService = {
	documentationUrl: getApiUrl(),
	async getConfiguration() {
		const { data } = await callApiBackend({ path: "/configuration" });
		return /** @type {Configuration} */ (data);
	},
	async getInfos() {
		const { data } = await callApiBackend({ path: "infos" });
		return /** @type {Infos} */ (data);
	},
};
