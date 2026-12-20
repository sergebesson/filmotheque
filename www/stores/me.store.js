// @ts-check
import { userService } from "../services/user.service.js";
import { reactive } from "vue";

// Une seule lecture par démarrage, partagée entre la garde et Profile.
/** @type {Promise<void | {error: unknown}> | undefined} */
let profileRequest;

const meStore = {
	state: reactive({
		/** @type {Partial<import("../services/user.service.js").Profile>} */
		me: {},
	}),

	get name() {
		return this.state.me.name;
	},
	get isAdmin() {
		return this.state.me.is_admin;
	},
	ensureLoaded() {
		profileRequest ??= userService.getMe()
			.then(data => { this.state.me = data; })
			.catch(error => ({ error }));
		return profileRequest;
	},
};

export { meStore };
