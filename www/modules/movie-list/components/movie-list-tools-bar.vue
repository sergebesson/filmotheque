<script>
import { infosStore } from "../../../stores/infos.store.js";
import { movieListStore } from "../../../stores/movie-list.store.js";
import MovieListButtonAll from "./movie-list-button-all.vue";
export default {
	components: { MovieListButtonAll },
	inject: ["navigationFocus"],
	data: () => ({ infosStore, movieListStore }),
	watch: {
		// L'autofocus initial ne se rejoue pas à la fermeture du dialogue.
		"infosStore.show": {
			flush: "post",
			handler(visible) { if (!visible) { this.navigationFocus.focus(); } },
		},
	},
	methods: {
		loadAllMovies() {
			this.navigationFocus.focus();
			void this.movieListStore.getAllMovies();
		},
	},
};
</script>

<template>
	<div class="movie-list-tools-bar tools-bar">
		<search class="tools-bar-flex1" :store-list="movieListStore" />
		<movie-list-button-all @load-all="loadAllMovies" />
	</div>
</template>
