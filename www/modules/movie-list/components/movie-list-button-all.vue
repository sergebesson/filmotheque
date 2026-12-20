<script>
import { movieListStore } from "../../../stores/movie-list.store.js";
export default {
	inject: ["navigationFocus"],
	data: () => ({ movieListStore }),
	methods: {
		loadAllMovies() {
			this.navigationFocus.focus();
			void this.movieListStore.getAllMovies();
		},
	},
};
</script>

<template>
	<v-btn icon aria-label="Tout charger" :disabled="movieListStore.state.loading" @click="loadAllMovies">
		<v-icon>download</v-icon>
		<v-tooltip activator="parent" :open-delay="500" location="bottom">tout charger</v-tooltip>
	</v-btn>
</template>
