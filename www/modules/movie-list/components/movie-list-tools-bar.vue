<script>
import { meStore } from "../../../stores/me.store.js";
import { movieListStore } from "../../../stores/movie-list.store.js";
import MovieListButtonAll from "./movie-list-button-all.vue";
export default {
	components: { MovieListButtonAll },
	data: () => ({ meStore, movieListStore }),
};
</script>

<template>
	<div class="movie-list-tools-bar tools-bar">
		<search class="tools-bar-flex1" :store-list="movieListStore" />
		<movie-list-button-all v-if="meStore.isAdmin" />
	</div>
</template>
