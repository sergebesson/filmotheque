<script>
import byteSize from "byte-size";
import { VOverlay } from "vuetify/components";
import MovieListActions from "./movie-list-actions.vue";

export default {
	components: { MovieListActions, VOverlay },
	props: { movie: { type: Object, required: true }, compact: Boolean, selected: Boolean },
	emits: ["open-detail", "watch-movie"],
	data: () => ({ actionsOpen: false }),
	watch: {
		compact() { this.actionsOpen = false; },
	},
	methods: {
		byteSize(bytes) {
			const { value: size, unit } = byteSize(bytes, { units: "iec_octet", precision: 2 });
			return `${size} ${unit}`;
		},
		focusActions() {
			if (this.actionsOpen) { this.$refs.actions.$el.querySelector("a[download]").focus({ preventScroll: true }); }
		},
		openDetail(button) {
			this.actionsOpen = false;
			this.$emit("open-detail", this.movie, button);
		},
		watchMovie(button) {
			const activator = this.compact ? this.$refs.actionsOverlay.activatorEl : button;
			this.actionsOpen = false;
			this.$emit("watch-movie", this.movie, activator);
		},
	},
};
</script>

<template>
	<div role="listitem">
		<v-list-item class="movie-list-item" :class="{ 'movie-list-item-selected': selected }">
			<button
				type="button" class="movie-list-item-text" :aria-expanded="selected"
				:aria-controls="selected ? 'movie-detail' : undefined" :aria-labelledby="`movie-title-${movie._id}`"
				@click="openDetail($event.currentTarget)"
			>
				<span :id="`movie-title-${movie._id}`" class="titre">{{ movie.title }}</span>
				<span class="file">{{ movie.file_name }} - {{ byteSize(movie.size) }}</span>
			</button>
			<template #append>
				<v-overlay
					v-if="compact" ref="actionsOverlay" v-model="actionsOpen"
					location-strategy="connected" location="bottom end" :offset="2" scroll-strategy="reposition"
					:scrim="false" :transition="false" content-class="movie-list-actions-popover"
					@after-enter="focusActions"
				>
					<template #activator="{ props }">
						<v-btn
							v-bind="props" icon="more_horiz" size="44" :aria-label="`Actions pour ${movie.title}`"
							:aria-expanded="actionsOpen" :aria-controls="actionsOpen ? `movie-actions-${movie._id}` : undefined"
						/>
					</template>
					<movie-list-actions
						:id="`movie-actions-${movie._id}`" ref="actions" :movie="movie"
						@activate="actionsOpen = false" @watch-movie="watchMovie"
					/>
				</v-overlay>
				<movie-list-actions v-else :movie="movie" @watch-movie="watchMovie" />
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
