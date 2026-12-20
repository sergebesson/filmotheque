// @ts-check
import { statisticsService } from "../services/statistics.service.js";
import { AbstractListStore } from "./abstract-list.store.js";

/** @typedef {import("../services/statistics.service.js").StatisticsRows} StatisticsRows */
/**
 * @template {keyof StatisticsRows} K
 * @typedef {import("../services/statistics.service.js").StatisticsPage<K>} StatisticsPage
 */

/**
 * @template {keyof StatisticsRows} K
 * @extends {AbstractListStore<StatisticsPage<K>, {rows: StatisticsRows[K][]}>}
 */
class StatisticsListStore extends AbstractListStore {
	/** @type {Set<StatisticsRows[K][typeof this.idKey]>} */
	ids = new Set();

	/**
	 * @param {K} collection
	 * @param {keyof StatisticsRows[K] & ("themoviedb_id" | "name")} idKey
	 */
	constructor(collection, idKey) {
		super({ rows: [] }, 0);
		this.collection = collection;
		this.idKey = idKey;
	}

	/** @override */
	get errorMessage() { return "Impossible de récupérer les statistiques"; }

	/**
	 * @override
	 * @param {import("./abstract-list.store.js").ListQuery} params
	 */
	fetchPage(params) {
		return statisticsService.getStatistics(this.collection, params);
	}

	/**
	 * @override
	 * @param {StatisticsPage<K>} data
	 */
	applyPage(data) {
		if (data.page === 1) { this.clearList(); }
		for (const entry of data[this.collection]) {
			const id = entry[this.idKey];
			// Le classement peut bouger entre deux requêtes. Éviter les lignes en double.
			if (this.ids.has(id)) { continue; }
			this.ids.add(id);
			this.state.rows.push(entry);
		}
	}

	/** @override */
	clearList() {
		this.ids.clear();
		this.state.rows = [];
	}
}

/**
 * Chaque liste appartient à une ouverture de la page Statistiques.
 * @template {keyof StatisticsRows} K
 * @param {K} collection
 * @param {keyof StatisticsRows[K] & ("themoviedb_id" | "name")} idKey
 */
export function createStatisticsListStore(collection, idKey) {
	return new StatisticsListStore(collection, idKey);
}
