<script>
// @ts-check
import debounce from "lodash/debounce.js";
import { useTemplateRef } from "vue";

/** @typedef {import("../../../stores/abstract-list.store.js").SearchList} SearchList */
/** @typedef {{ navigationFocus: ReturnType<typeof import("../navigation-focus.js").navigationFocus>, storeList: SearchList, search: string, searchDebounced: import("lodash").DebouncedFunc<() => Promise<void>> }} SearchContext */

const debounceTimeToSearch = 1000;

export default {
	inject: ["navigationFocus"],
	/**
	 * Singleton de liste lu via state.search, jamais muté ici.
	 * setSearch(string): Promise<void> consomme les erreurs via ERROR ; délai de saisie 1000 ms.
	 * Au démontage, cancel annule le callback différé, pas une requête déjà partie.
	 */
	props: {
		storeList: { type: /** @type {import("vue").PropType<SearchList>} */ (Object), required: true },
	},
	setup() { return { clearButton: useTemplateRef("clearButton") }; },
	data: () => ({ search: "" }),
	watch: {
		/** @this {SearchContext} */
		search() { this.searchDebounced(); },
		"storeList.state.search"(storeSearch) {
			if (this.search !== storeSearch) { this.search = storeSearch; }
		},
	},
	/** @this {SearchContext} */
	created() {
		this.search = this.storeList.state.search;
		this.searchDebounced = debounce(async () => {
			if (this.search === this.storeList.state.search) { return; }
			await this.storeList.setSearch(this.search);
		}, debounceTimeToSearch);
	},
	/** @this {SearchContext & { $el: HTMLElement }} */
	mounted() {
		this.navigationFocus.search = this.$el.querySelector("input");
	},
	/** @this {SearchContext} */
	beforeUnmount() {
		this.navigationFocus.search = null;
		this.searchDebounced.cancel();
	},
	methods: {
		/** @param {KeyboardEvent} event */
		clearByKey(event) {
			if (event.defaultPrevented || event.isComposing || !(event.target instanceof HTMLInputElement)) { return; }
			event.preventDefault();
			this.search = "";
		},
	},
};
</script>

<template>
	<div class="search" @keydown.shift.backspace.exact="clearByKey">
		<v-text-field
			v-model.trim="search" label="Rechercher..." clearable hide-details autofocus
			@click:clear="search = ''"
		>
			<template #clear="{ props }">
				<v-icon
					v-bind="props" ref="clearButton" class="search-clear" icon="close"
					aria-label="Effacer la recherche" aria-keyshortcuts="Shift+Backspace"
				/>
				<v-tooltip :activator="clearButton" :open-delay="500" open-on-focus>Effacer la recherche · Maj + Retour arrière</v-tooltip>
			</template>
		</v-text-field>
	</div>
</template>

<style>
.search .v-field__input { min-width: 88px; }
.search .search-clear {
	display: inline-grid;
	place-items: center;
	width: 32px;
	height: 32px;
	margin-block: -4px;
	padding: 3px;
	border-radius: 50%;
	background-clip: content-box;
	color: var(--filmotheque-primary);
	font-size: 20px;
	opacity: 1;
	transition: background-color 160ms;
}
.search .search-clear:is(:hover, :focus-visible) { background-color: #f1e4da; }
</style>
