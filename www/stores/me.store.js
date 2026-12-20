import { callApiBackend } from "../common/call-api-backend.js";
import { reactive } from "vue";

// Une seule lecture par démarrage, partagée entre la garde et Profile.
let profileRequest;

const meStore = {
	state: reactive({
		me: {},
	}),

	get name() {
		return this.state.me.name;
	},
	get isAdmin() {
		return this.state.me.is_admin;
	},
	ensureLoaded() {
		profileRequest ??= callApiBackend({ url: "/api/users/me" })
			.then(({ data }) => { this.state.me = data; })
			.catch(error => ({ error }));
		return profileRequest;
	},
};

export { meStore };
