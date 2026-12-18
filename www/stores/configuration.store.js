// @ts-check
import { applicationService } from "../services/application.service.js";
import cloneDeep from "lodash/cloneDeep.js";
import get from "lodash/get.js";
import { reactive } from "vue";

/** @typedef {import("../services/application.service.js").Configuration} Configuration */

const configurationStore = {
	state: reactive({
		/** @type {Configuration} */
		configuration: {},
	}),
	/**
	 * @template {keyof Configuration} K
	 * @param {K} fromPath
	 * @param {NonNullable<Configuration[K]>} defaultValue
	 * @returns {NonNullable<Configuration[K]>}
	 */
	getValue(fromPath, defaultValue) {
		return cloneDeep(get(this.state.configuration, fromPath, defaultValue));
	},
	async load() {
		this.state.configuration = await applicationService.getConfiguration();
	},
};

export { configurationStore };
