// @ts-check
import { applicationService } from "../services/application.service.js";
import { reactive } from "vue";

import { eventBus, eventName } from "../eventBus.js";

const infosStore = {
	state: reactive({
		show: false,
		/** @type {Partial<import("../services/application.service.js").Infos>} */
		infos: {},
	}),

	get show() {
		return this.state.show;
	},
	showFlash() {
		this.state.show = true;
	},
	hideFlash() {
		this.state.show = false;
	},
	get infos() {
		return this.state.infos;
	},
	async loadInfos() {
		try {
			this.state.infos = await applicationService.getInfos();
		} catch (error) {
			eventBus.emit(eventName.ERROR, {
				message: "Impossible de récupérer les informations de l'api", error,
			});
		}
	},
};

export { infosStore };
