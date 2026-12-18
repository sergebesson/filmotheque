// @ts-check
import { callApiBackend, getApiUrl } from "../common/call-api-backend.js";

/**
 * @typedef {{
 *   name: string,
 *   pseudo: string,
 *   sexe: "F" | "M",
 *   is_admin?: boolean,
 * }} Profile
 */

/**
 * @typedef {Profile & {
 *   password: string,
 *   active: boolean,
 *   description: string,
 *   is_admin: boolean,
 *   statistics?: import("./statistics.service.js").Counters,
 * }} UserDetail
 */

/** @typedef {{page: number, page_size: number, search?: string}} UserQuery */

/**
 * @typedef {{
 *   page: number,
 *   page_size: number,
 *   total_pages: number,
 *   total_users: number,
 *   users: UserDetail[],
 * }} UserPage
 */

/**
 * @typedef {{
 *   number_imported: number,
 * } & ({number_skipped: number} | {number_removed: number})} ImportResult
 */

const mePath = "users/me";

/** @param {string} name */
function userPath(name) {
	return `users/${encodeURIComponent(name)}`;
}

const userService = {
	meUrl: getApiUrl(mePath),
	exportUrl: getApiUrl("users/admin/export"),
	/** @param {string} name */
	avatarUrl(name) {
		return getApiUrl(`${userPath(name)}/avatar`);
	},
	async getMe() {
		const { data } = await callApiBackend({ path: mePath });
		return /** @type {Profile} */ (data);
	},
	/** @param {UserQuery} params */
	async getUsers(params) {
		const { data } = await callApiBackend({ path: "users", params });
		return /** @type {UserPage} */ (data);
	},
	/**
	 * @param {File} jsonFile
	 * @param {boolean} replace
	 */
	async importUsers(jsonFile, replace) {
		const { data } = await callApiBackend({
			method: "post", path: "users/admin/import", jsonFile,
			params: replace ? { mode: "replace" } : {},
		});
		return /** @type {ImportResult} */ (data);
	},
};

/**
 * Données du détail utilisateur et opérations HTTP, sans dépendance à la validation.
 * La lecture ajoute les statistiques au profil. Les mutations n'envoient que
 * les champs explicitement énumérés ci-dessous.
 * Les opérations HTTP rejettent sans afficher : leur appelant possède l'erreur.
 * load/createUser/saveUser/deleteUser résolvent la même instance (Promise<User>) ;
 * getByName résout une nouvelle instance chargée. Les réponses remplacent les champs,
 * dont le pseudo éventuellement normalisé par le serveur après envoi d'une chaîne vide.
 * isDeleted reste local, activé après DELETE réussi ; isAdmin lit is_admin reçu du serveur.
 */
class User {
	name = "";
	active = true;
	password = "";
	pseudo = "";
	description = "";
	/** @type {Profile["sexe"] | ""} */
	sexe = "";
	/** @type {import("./statistics.service.js").Counters | null} */
	statistics = null;
	// Fourni par le serveur après chargement ou enregistrement.
	/** @type {boolean | undefined} */
	is_admin;
	isDeleted = false;

	/** @param {string} name */
	static async getByName(name) {
		const user = new User();
		return await user.load(name);
	}

	/**
	 * HEAD 204 → true, 404 → false. Tout autre échec rejette.
	 * @param {string} name
	 */
	static async userExists(name) {
		const { status } = await callApiBackend({
			method: "head", path: userPath(name),
			validateStatus: (statusToValidate) =>
				statusToValidate === 204 || statusToValidate === 404,
		});
		return status === 204;
	}

	/** @param {string} name */
	async load(name) {
		const { data: user } = await callApiBackend({
			method: "get", path: userPath(name),
		});
		Object.assign(this, /** @type {UserDetail} */ (user));
		return this;
	}

	get isAdmin() {
		return this.is_admin;
	}

	async saveUser() {
		const { data: user } = await callApiBackend({
			method: "patch", path: userPath(this.name),
			data: {
				active: this.active,
				password: this.password,
				pseudo: this.pseudo,
				description: this.description,
				sexe: this.sexe,
			},
		});
		Object.assign(this, /** @type {UserDetail} */ (user));
		return this;
	}
	async createUser() {
		const { data: user } = await callApiBackend({
			method: "post", path: "users",
			data: {
				name: this.name,
				active: this.active,
				password: this.password,
				pseudo: this.pseudo,
				description: this.description,
				sexe: this.sexe,
			},
		});
		Object.assign(this, /** @type {UserDetail} */ (user));
		return this;
	}

	async deleteUser() {
		await callApiBackend({ method: "delete", path: userPath(this.name) });
		this.isDeleted = true;
		return this;
	}
}

export { User, userService };
