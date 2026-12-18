<script>
import throttle from "lodash/throttle.js";

const throttleTimeToScroll = 50;
const nbOfPixelsBeforeAddingToScroll = 10;

export default {
	/**
	 * Les getters fullList et canLoadNextPage restent faux pendant le chargement.
	 * nextPage() vérifie si le chargement est possible et gère les erreurs.
	 * Remplit la zone visible tant que le contenu tient sans défiler.
	 * Scroll limité à un callback par 50 ms ; cancel au démontage annule le callback restant,
	 * pas une requête déjà partie. Le composant ne modifie pas directement le store.
	 */
	props: {
		storeList: { type: Object, required: true },
		table: Boolean,
	},
	watch: {
		"storeList.state.loading": {
			flush: "post",
			handler(loading) {
				// Une recherche peut remplacer la page 1 sans changer la pagination.
				const { page, search } = this.storeList.state;
				if (!loading && page === 1 && search !== undefined) { this.$el.scrollTop = 0; }
			},
		},
		"storeList.canLoadNextPage": {
			flush: "post",
			handler(canLoad) {
				if (canLoad) { this.fillIfNeeded(); }
			},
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
	},
	beforeUnmount() {
		this.onScroll.cancel();
		this.resizeObserver.disconnect();
	},
	methods: {
		fillIfNeeded() {
			const { clientHeight, scrollHeight } = this.$el;
			if (clientHeight > 0 && scrollHeight <= clientHeight) {
				void this.storeList.nextPage();
			}
		},
	},
};
</script>

<template>
	<div class="infinite-list" role="list" @scroll="onScroll">
		<component :is="table ? 'table' : 'div'" :aria-label="table ? $attrs['aria-label'] : undefined">
			<slot name="header" />
			<transition-group name="infinite-list-transition" :tag="table ? 'tbody' : 'div'">
				<slot />
			</transition-group>
		</component>
		<spinner v-if="!storeList.fullList && !storeList.state.failed" :animate="storeList.state.loading" />
		<slot name="footer" />
	</div>
</template>

<style>
.infinite-list { overflow-y: auto; scroll-snap-type: x mandatory; }
.infinite-list-transition-enter-active { transition: opacity .5s, transform .5s; }
.infinite-list-transition-enter-from, .infinite-list-transition-leave-to { opacity: 0; transform: translateY(-100px); }
.infinite-list-transition-leave-active { position: absolute; }
.infinite-list-transition-item { scroll-snap-align: start; transition: all .5s; }
.infinite-list .spinner { padding: 10px 0; min-height: 25px; }
.infinite-list > .spinner.animated {
	position: sticky;
	bottom: 0;
	z-index: 1;
	pointer-events: none;
}
/* Compenser les marges du spinner sans modifier la course du curseur. */
.infinite-list > .spinner.animated::before {
	content: "";
	position: absolute;
	inset: 0 -30px 0 -20px;
	background: rgb(255 255 255 / 65%);
}
.infinite-list > .spinner.animated > div {
	top: 50%;
	transform: translateY(-50%);
}
</style>
