<script>
// @ts-check
import debounce from "lodash/debounce.js";
import { useId } from "vue";

/** @typedef {import("../../../stores/movie-list.store.js").SearchList} SearchList */
/** @typedef {{ navigationFocus: ReturnType<typeof import("../navigation-focus.js").navigationFocus>, storeList: SearchList, search: string, searchInProgress: boolean, searchDebounced: import("lodash").DebouncedFunc<() => Promise<void>> }} SearchContext */

const debounceTimeToSearch = 1000;

export default {
	inject: ["navigationFocus"],
	/**
	 * Singleton de liste lu via state.{search: string, loading: boolean}, jamais muté ici.
	 * setSearch(string): Promise<void> consomme les erreurs via ERROR ; délai de saisie 1000 ms.
	 * Au démontage, cancel annule le callback différé, pas une requête déjà partie.
	 */
	props: {
		storeList: { type: /** @type {import("vue").PropType<SearchList>} */ (Object), required: true },
	},
	setup() { return { clearButtonId: useId() }; },
	data: () => ({ search: "", searchInProgress: false }),
	watch: {
		/** @this {SearchContext} */
		search() { this.searchDebounced(); },
		"storeList.state.loading"(loading) {
			this.searchInProgress = this.searchInProgress && loading;
		},
		"storeList.state.search"(storeSearch) {
			if (this.search !== storeSearch) { this.search = storeSearch; }
		},
	},
	/** @this {SearchContext} */
	created() {
		this.search = this.storeList.state.search;
		this.searchDebounced = debounce(async () => {
			if (this.search === this.storeList.state.search) { return; }
			this.searchInProgress = true;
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
		/** @param {KeyboardEvent} event */
		activateClearIcon(event) {
			if (event.currentTarget instanceof HTMLElement) { event.currentTarget.click(); }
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
					v-bind="props" :id="clearButtonId" icon="$clear" aria-label="Effacer la recherche" aria-keyshortcuts="Shift+Backspace"
					@keydown.enter.space.prevent.stop="activateClearIcon"
				/>
				<v-tooltip :activator="`#${clearButtonId}`" :open-delay="500" open-on-focus>Effacer la recherche · Maj + Retour arrière</v-tooltip>
			</template>
		</v-text-field>
		<spinner :animate="searchInProgress" />
	</div>
</template>

<style>
.search { position: relative; }
/* Pas de prop équivalente pour réserver la place au spinner dans l'input interne
 * sans changer la largeur/position des icônes ou la zone de saisie. */
.search .v-field__input { min-width: 88px; padding-right: 30px; }
.search .spinner { position: absolute; bottom: 4px; pointer-events: none; }
</style>
