import { callApiBackend } from "../common/call-api-backend.js";
import { configurationStore } from "./configuration.store.js";

// Chaque liste appartient à une ouverture de la page Statistiques.
export function createStatisticsList(collection, idKey) {
	const ids = new Set();
	const pageSize = configurationStore.getValue("pageSize", 30);
	return {
		idKey,
		state: { started: false, page: 0, totalPages: 1, rows: [], loading: false, failed: false },
		async nextPage() {
			const state = this.state;
			if (state.loading || state.failed || state.page >= state.totalPages) { return; }
			state.started = true;
			state.loading = true;
			try {
				const { data } = await callApiBackend({
					url: `/api/statistics/${collection}`,
					params: { page: state.page + 1, page_size: pageSize },
				});
				for (const entry of data[collection]) {
					const id = entry[idKey];
					// Le classement peut bouger entre deux requêtes. Éviter les lignes en double.
					if (ids.has(id)) { continue; }
					ids.add(id);
					state.rows.push(entry);
				}
				state.totalPages = data.total_pages;
				state.page = data.page;
			} catch {
				state.failed = true;
			} finally {
				state.loading = false;
			}
		},
		retry() {
			this.state.failed = false;
			return this.nextPage();
		},
	};
}
