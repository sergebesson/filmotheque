// @ts-check
import { userService } from "../services/user.service.js";
import { AbstractListStore } from "./abstract-list.store.js";

/** @typedef {import("../services/user.service.js").UserPage & {refreshOnOpen: boolean}} UserPage */
/**
 * @typedef {{
 *   users: import("../services/user.service.js").UserDetail[],
 *   updating: boolean,
 *   updateFailed: boolean,
 *   refreshOnOpen: boolean,
 * }} UserState
 */

/** @extends {AbstractListStore<UserPage, UserState>} */
class UserListStore extends AbstractListStore {
	constructor() {
		super({ users: [], updating: false, updateFailed: false, refreshOnOpen: false });
	}

	/** @override */
	get errorMessage() { return "Impossible de récupérer la liste des utilisateurs"; }

	/**
	 * @override
	 * @param {import("./abstract-list.store.js").ListQuery} params
	 */
	async fetchPage(params) {
		// Conserver une éventuelle invalidation survenue pendant la requête.
		const { refreshOnOpen } = this.state;
		const data = await userService.getUsers(params);
		return { ...data, refreshOnOpen };
	}

	/**
	 * @override
	 * @param {UserPage} data
	 */
	applyPage(data) {
		if (data.page === 1) {
			this.state.users = data.users;
			this.state.updateFailed = false;
			if (data.refreshOnOpen) { this.state.refreshOnOpen = false; }
		} else {
			this.state.users = this.state.users.concat(data.users);
		}
	}

	/** @override */
	clearList() { this.state.users = []; }

	invalidate() { this.state.refreshOnOpen = true; }

	/**
	 * Rafraîchit les pages déjà chargées après mutation. Rejette sans ERROR : users.vue
	 * possède l'attente et la présentation ; updateFailed signale la liste conservée,
	 * y compris après navigation. Une lecture remplaçant la liste retire ce signal.
	 * updating est libéré même en cas de rejet.
	 */
	async update() {
		this.state.updating = true;
		try {
			/** @type {import("../services/user.service.js").UserQuery} */
			const params = {
				page: 1,
				page_size: this.state.page * this.pageSize,
			};
			if (this.state.search !== "") {
				params.search = this.state.search;
			}
			const { total_users: totalUsers, users } = await userService.getUsers(params);

			this.state.page = Math.ceil(users.length / this.pageSize);
			this.state.totalPages = Math.ceil(totalUsers / this.pageSize);
			this.state.users = users;
			this.state.failed = false;
			this.state.updateFailed = false;
		} catch (error) {
			this.state.updateFailed = true;
			throw error;
		} finally {
			this.state.updating = false;
		}
	}
}

export const userListStore = new UserListStore();
