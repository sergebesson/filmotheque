<script>
import byteSize from "byte-size";
import { VOverlay } from "vuetify/components";
import { movieListStore } from "../../../stores/movie-list.store.js";
import MovieListActions from "./movie-list-actions.vue";

export default {
	components: { MovieListActions, VOverlay },
	inject: ["navigationFocus"],
	props: {
		movie: { type: Object, required: true },
		compact: Boolean,
	},
	data: () => ({ actionsOpen: false }),
	computed: {
		selected() { return movieListStore.state.selectedMovie === this.movie; },
		expanded() { return this.selected && movieListStore.state.detailOpened; },
	},
	watch: {
		compact() { this.actionsOpen = false; },
	},
	methods: {
		byteSize(bytes) {
			const { value: size, unit } = byteSize(bytes, { units: "iec_octet", precision: 2 });
			return `${size} ${unit}`;
		},
		focusActions() {
			if (this.actionsOpen) { this.$refs.actions.$el.querySelector("button").focus({ preventScroll: true }); }
		},
		openDetail() {
			this.actionsOpen = false;
			if (this.expanded) { return this.navigationFocus.focus(); }
			movieListStore.selectMovie(this.movie);
			movieListStore.openDetail();
		},
	},
};
</script>

<template>
	<div role="listitem">
		<v-list-item class="movie-list-item" :class="{ 'movie-list-item-selected': selected }">
			<button
				type="button" class="movie-list-item-text" :aria-current="selected || undefined" :aria-expanded="expanded"
				:aria-controls="expanded ? 'movie-detail' : undefined" :aria-labelledby="`movie-title-${movie._id}`"
				@mousedown.left.prevent @click="openDetail"
			>
				<span :id="`movie-title-${movie._id}`" class="titre">{{ movie.title }}</span>
				<span class="file">{{ movie.file_name }} - {{ byteSize(movie.size) }}</span>
			</button>
			<template #append>
				<v-overlay
					v-if="compact" v-model="actionsOpen" close-on-content-click
					location-strategy="connected" location="bottom end" :offset="2" scroll-strategy="reposition"
					:scrim="false" :transition="false" content-class="movie-list-actions-popover"
					@after-enter="focusActions" @after-leave="navigationFocus.focus()"
				>
					<template #activator="{ props }">
						<v-btn
							v-bind="props" :id="`movie-actions-button-${movie._id}`" icon size="44"
							:aria-label="`Actions pour ${movie.title}`" aria-keyshortcuts="Alt+ArrowDown"
							:aria-expanded="actionsOpen" :aria-controls="actionsOpen ? `movie-actions-${movie._id}` : undefined"
						>
							<v-icon icon="more_horiz" />
							<v-tooltip activator="parent" :open-delay="500" open-on-focus>Actions · Alt + ↓</v-tooltip>
						</v-btn>
					</template>
					<movie-list-actions :id="`movie-actions-${movie._id}`" ref="actions" :movie="movie" />
				</v-overlay>
				<movie-list-actions v-else :movie="movie" />
			</template>
		</v-list-item>
		<v-divider />
	</div>
</template>

<style>
.movie-list-actions-popover {
	width: max-content;
	padding: 3px 5px;
	border: 1px solid var(--filmotheque-text-light);
	border-radius: 8px;
	background: rgb(var(--v-theme-surface));
	box-shadow: 0 4px 14px #0003;
}
.movie-list-item .v-btn[aria-expanded="true"] { background: var(--filmotheque-over-background); }
</style>
