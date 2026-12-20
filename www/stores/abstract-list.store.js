// @ts-check
import { reactive } from "vue";
import { eventBus, eventName } from "../eventBus.js";
import { configurationStore } from "./configuration.store.js";

/** @typedef {{page: number, page_size: number, search?: string}} ListQuery */
/**
 * @typedef {{
 *   state: {search: string},
 *   setSearch: (search: string) => Promise<void>,
 * }} SearchList
 */

/**
 * @abstract
 * @template {{page: number, total_pages: number}} Page
 * @template {object} State
 */
export class AbstractListStore {
	/**
	 * @param {State} initialState
	 * @param {number} [page] La page 0 laisse infinite-list déclencher le premier chargement.
	 */
	constructor(initialState, page = 1) {
		this.state = Object.assign(reactive({
			page, totalPages: 1, search: "", loading: false, failed: false,
		}), initialState);
	}

	/**
	 * @abstract
	 * @returns {string}
	 */
	get errorMessage() {
		throw new Error("errorMessage doit être défini");
	}

	/**
	 * @abstract
	 * @param {ListQuery} params
	 * @returns {Promise<Page>}
	 */
	fetchPage(params) { // eslint-disable-line no-unused-vars -- signature abstraite
		throw new Error("fetchPage doit être implémentée");
	}

	/**
	 * @abstract
	 * @param {Page} data
	 */
	applyPage(data) { // eslint-disable-line no-unused-vars -- signature abstraite
		throw new Error("applyPage doit être implémentée");
	}

	/** @abstract */
	clearList() {
		throw new Error("clearList doit être implémentée");
	}

	get pageSize() {
		return configurationStore.getValue("pageSize", 30);
	}

	get fullList() {
		return !this.state.loading && !this.state.failed && this.state.page >= this.state.totalPages;
	}

	get canLoadNextPage() {
		return !this.state.loading && !this.state.failed && this.state.page < this.state.totalPages;
	}

	async nextPage() {
		if (!this.canLoadNextPage) { return; }
		await this.loadPage(this.state.page + 1);
	}

	/** @param {string} search */
	async setSearch(search) {
		this.state.search = search;
		await this.loadPage();
	}

	/**
	 * Récupère une page avec la recherche courante sans modifier la liste.
	 * @param {number} page
	 * @param {number} pageSize
	 */
	fetchFilteredPage(page, pageSize) {
		const { search } = this.state;
		/** @type {ListQuery} */
		const params = { page, page_size: pageSize };
		if (search !== "") { params.search = search; }
		return this.fetchPage(params);
	}

	/** Seule une réponse correspondant à la recherche courante modifie la liste et ses indicateurs. */
	async loadPage(page = 1, pageSize = this.pageSize) {
		const { search } = this.state;
		try {
			this.state.loading = true;
			this.state.failed = false;
			const data = await this.fetchFilteredPage(page, pageSize);
			if (search !== this.state.search) { return; }
			this.state.page = data.page;
			this.state.totalPages = data.total_pages;
			this.applyPage(data);
		} catch (error) {
			if (search !== this.state.search) { return; }
			this.state.failed = true;
			if (page === 1) {
				this.clearList();
				this.state.page = 1;
				this.state.totalPages = 1;
			}
			eventBus.emit(eventName.ERROR, { message: this.errorMessage, error });
		} finally {
			if (search === this.state.search) { this.state.loading = false; }
		}
	}
}
