<script>
import { VTab, VTabs } from "vuetify/components";
import { meStore } from "../../stores/me.store.js";
import { createStatisticsList } from "../../stores/statistics-list.js";
import { counters, formatCount } from "./counters.js";

const tabs = [
	{ id: "movies", label: "Films", heading: "Titre du film", caption: "Totaux par film", empty: "Aucun film" },
	{ id: "users", label: "Utilisateurs", heading: "Utilisateur", caption: "Totaux par utilisateur", empty: "Aucun utilisateur" },
];

export default {
	components: { VTab, VTabs },
	data: () => ({
		meStore, tabs, counters, tab: "movies",
		lists: {
			movies: createStatisticsList("movies", "themoviedb_id"),
			users: createStatisticsList("users", "name"),
		},
	}),
	computed: {
		accessState() {
			if (!this.meStore.name) { return "unknown"; }
			return this.meStore.isAdmin === true ? "allowed" : "denied";
		},
		activeList() { return this.accessState === "allowed" ? this.lists[this.tab] : null; },
	},
	watch: {
		accessState: {
			immediate: true,
			handler(state) { if (state === "denied") { this.$router.replace({ name: "movies" }); } },
		},
		activeList: {
			immediate: true,
			handler(list) { if (list && !list.state.started) { void list.nextPage(); } },
		},
	},
	methods: { formatCount },
};
</script>

<template>
	<section v-if="accessState === 'allowed'" class="statistics-page" aria-labelledby="statistics-title">
		<header class="statistics-heading">
			<h1 id="statistics-title">Statistiques</h1>
			<p>Totaux cumulés des téléchargements et des visionnages</p>
		</header>
		<v-tabs v-model="tab" class="statistics-tabs" color="primary" aria-label="Afficher les totaux par">
			<v-tab
				v-for="item in tabs" :id="'statistics-tab-' + item.id" :key="item.id" :value="item.id"
				:aria-controls="'statistics-panel-' + item.id"
			>
				{{ item.label }}
			</v-tab>
		</v-tabs>
		<section
			v-for="item in tabs" v-show="tab === item.id" :id="'statistics-panel-' + item.id" :key="item.id"
			class="statistics-panel" role="tabpanel" :aria-labelledby="'statistics-tab-' + item.id"
		>
			<infinite-list
				v-if="lists[item.id].state.started" :store-list="lists[item.id]"
				role="region" :aria-label="item.caption" tabindex="0"
			>
				<template #content>
					<table class="statistics-table" :aria-label="item.caption">
						<thead>
							<tr>
								<th scope="col">{{ item.heading }}</th>
								<th v-for="counter in counters" :key="counter.key" scope="col" :aria-label="counter.label">
									<v-tooltip location="bottom" open-on-focus open-on-click>
										<template #activator="{ props }">
											<button v-bind="props" class="statistics-counter-icon" type="button" :aria-label="counter.label">
												<v-icon size="18" aria-hidden="true">{{ counter.icon }}</v-icon>
											</button>
										</template>
										{{ counter.label }}
									</v-tooltip>
								</th>
								<th scope="col" aria-sort="descending">
									<span class="statistics-total-heading">Total <span aria-hidden="true">↓</span></span>
								</th>
							</tr>
						</thead>
						<transition-group name="infinite-list-transition" tag="tbody">
							<tr v-for="row in lists[item.id].state.rows" :key="row[lists[item.id].idKey]">
								<th v-if="item.id === 'movies'" scope="row">
									<span class="statistics-name" :title="row.title">{{ row.title }}</span>
								</th>
								<th v-else scope="row">
									<span class="statistics-account">
										<avatar :name="row.name" size="var(--statistics-avatar-size)" aria-hidden="true" />
										<span class="statistics-name" :title="row.pseudo">{{ row.pseudo }}</span>
										<small class="statistics-name statistics-login" :title="row.name">{{ row.name }}</small>
									</span>
								</th>
								<td v-for="counter in counters" :key="counter.key">{{ formatCount(row[counter.key]) }}</td>
								<td>{{ formatCount(row.total) }}</td>
							</tr>
						</transition-group>
					</table>
					<div v-if="lists[item.id].state.failed" class="statistics-status">
						<p role="alert">Impossible de charger les statistiques.</p>
						<v-btn @click="lists[item.id].retry()">Réessayer</v-btn>
					</div>
					<p v-else-if="lists[item.id].state.totalPages === 0" class="statistics-status" role="status">{{ item.empty }}</p>
				</template>
			</infinite-list>
		</section>
	</section>
</template>

<style>
.statistics-page {
	--statistics-gutter: clamp(8px, 4vw, 32px);
	--statistics-cell-padding: clamp(3px, 1.5vw, 16px);
	--statistics-avatar-size: 28px;
	--statistics-text: #29211c;
	--statistics-muted: #62554d;
	--statistics-divider: #e6ddd6;
	--statistics-subtle: #faf6f2;
	flex: 1;
	min-height: 0;
	display: flex;
	flex-direction: column;
	color: var(--statistics-text);
	background: white;
	font-size: 14px;
}
.statistics-heading { padding: 18px var(--statistics-gutter); border-block: 1px solid var(--statistics-divider); }
.statistics-heading h1 { margin: 0 0 2px; font-size: 25px; line-height: 1.2; }
.statistics-heading p { margin: 0; color: var(--statistics-muted); }
.statistics-tabs { flex: none; margin-inline: var(--statistics-gutter); }
.statistics-panel { display: flex; flex: 1; min-height: 0; padding: 0 var(--statistics-gutter) 8px; }
.statistics-panel .infinite-list { flex: 1; min-width: 0; scrollbar-gutter: stable; }
.statistics-table { width: 100%; border-collapse: separate; border-spacing: 0; table-layout: fixed; font-variant-numeric: tabular-nums; }
.statistics-table th, .statistics-table td {
	padding: 10px var(--statistics-cell-padding);
	border-bottom: 1px solid var(--statistics-divider);
	text-align: right;
}
.statistics-table thead th {
	position: sticky;
	top: 0;
	z-index: 1;
	color: var(--statistics-muted);
	background: var(--statistics-subtle);
	font-weight: 500;
	white-space: nowrap;
}
.statistics-table thead th:nth-child(2), .statistics-table thead th:nth-child(3) { width: 14%; }
.statistics-table thead th:last-child { width: 16%; }
.statistics-table th:first-child { text-align: left; }
.statistics-table tbody th { font-weight: 400; }
.statistics-table .infinite-list-transition-enter-active { transition: opacity .5s, transform .5s; }
.statistics-table th:last-child, .statistics-table td:last-child { color: var(--filmotheque-primary); font-weight: 600; }
.statistics-counter-icon, .statistics-total-heading { display: inline-flex; align-items: center; gap: 4px; }
.statistics-account { display: flex; align-items: center; gap: 7px; }
.statistics-account .v-avatar { flex: none; }
.statistics-name { display: block; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.statistics-login { flex: none; max-width: 44%; color: var(--statistics-muted); font-size: 12px; }
.statistics-status { padding: 10px var(--statistics-cell-padding); }
@media (min-width: 760px) {
	.statistics-table thead th:nth-child(2), .statistics-table thead th:nth-child(3) { width: 5rem; }
	.statistics-table thead th:last-child { width: 5.5rem; }
}
@media (max-width: 420px) {
	.statistics-page { --statistics-avatar-size: 22px; }
	.statistics-account { gap: 4px; }
	.statistics-table thead th { font-size: 12px; }
	.statistics-table thead th:last-child { width: 52px; }
}
</style>
