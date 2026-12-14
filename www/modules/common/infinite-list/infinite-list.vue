<script>
import throttle from "lodash/throttle.js";

const throttleTimeToScroll = 50;
const nbOfPixelsBeforeAddingToScroll = 10;

export default {
	/**
	 * Source paginée lue via state.{page: number, totalPages: number, loading: boolean}.
	 * nextPage(): Promise<void> gère les écritures et les erreurs.
	 * Remplit la zone visible tant que le contenu tient sans défiler.
	 * Scroll limité à un callback par 50 ms ; cancel au démontage annule le callback restant,
	 * pas une requête déjà partie. Le composant ne modifie pas directement le store.
	 */
	props: {
		storeList: { type: Object, required: true },
	},
	computed: {
		fullList() {
			return !this.storeList.state.loading && this.storeList.state.page >= this.storeList.state.totalPages;
		},
		pagination() {
			const { page, totalPages } = this.storeList.state;
			return [page, totalPages];
		},
	},
	watch: {
		pagination: {
			flush: "post",
			handler: "fillIfNeeded",
		},
	},
	created() {
		this.onScroll = throttle(async (event) => {
			const target = event.target;
			if (target.offsetHeight + target.scrollTop + nbOfPixelsBeforeAddingToScroll >= target.scrollHeight) {
				await this.storeList.nextPage();
			}
		}, throttleTimeToScroll);
	},
	mounted() {
		this.resizeObserver = new ResizeObserver(this.fillIfNeeded);
		this.resizeObserver.observe(this.$el);
		// Un chargement peut remplacer les lignes tout en restant à la même page.
		const items = this.$refs.items?.$el;
		if (items) { this.resizeObserver.observe(items); }
	},
	beforeUnmount() {
		this.onScroll.cancel();
		this.resizeObserver.disconnect();
	},
	methods: {
		scrollToBottom() {
			this.$el.scrollTop = this.$el.scrollHeight;
		},
		fillIfNeeded() {
			const { clientHeight, scrollHeight } = this.$el;
			const { page, totalPages, loading } = this.storeList.state;
			if (!loading && page < totalPages && clientHeight > 0 && scrollHeight <= clientHeight) {
				void this.storeList.nextPage();
			}
		},
	},
};
</script>

<template>
	<div class="infinite-list" role="list" @scroll="onScroll">
		<slot name="content">
			<transition-group ref="items" name="infinite-list-transition" tag="div">
				<slot />
			</transition-group>
		</slot>
		<spinner v-if="!fullList" :animate="storeList.state.loading" />
	</div>
</template>

<style>
.infinite-list { overflow-y: auto; scroll-snap-type: x mandatory; }
.infinite-list-transition-enter-from, .infinite-list-transition-leave-to { opacity: 0; transform: translateY(-100px); }
.infinite-list-transition-leave-active { position: absolute; }
.infinite-list-transition-item { scroll-snap-align: start; transition: all .5s; }
.infinite-list .spinner { padding: 10px 0; min-height: 25px; }
</style>
