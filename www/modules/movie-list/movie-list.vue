<script>
import groupBy from "lodash/groupBy.js";
import MovieDetail from "./components/movie-detail.vue";
import MovieListItem from "./components/movie-list-item.vue";
import MoviePlayer from "./components/movie-player.vue";
import { movieListStore } from "../../stores/movie-list.store.js";

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });

export default {
	components: { MovieDetail, MovieListItem, MoviePlayer },
	data: () => ({
		movieListStore, compact: false, detailMovie: null, detailActivator: null,
		playingMovie: null, playerActivator: null,
	}),
	computed: {
		moviesByGroup() { return groupBy(this.movieListStore.state.movies, "date_added"); },
	},
	watch: {
		"movieListStore.state.movies"(movies) {
			if (this.detailMovie && !movies.some(movie => movie._id === this.detailMovie._id)) {
				void this.closeDetail();
			}
		},
	},
	async created() {
		if (this.movieListStore.state.movies.length === 0) { await this.movieListStore.getMovies(); }
	},
	mounted() {
		this.resizeObserver = new ResizeObserver(([entry]) => { this.compact = entry.contentRect.width < 600; });
		this.resizeObserver.observe(this.$refs.listPanel);
	},
	beforeUnmount() { this.resizeObserver.disconnect(); },
	methods: {
		// L'API fournit une date sans heure : minuit local, pas minuit UTC.
		dateAddedFilter(dateAdded) { return dateFormat.format(new Date(`${dateAdded}T00:00:00`)); },
		async openDetail(movie, activator) {
			this.detailMovie = movie;
			this.detailActivator = activator;
			await this.$nextTick();
			this.$refs.detail?.focusTitle();
		},
		async closeDetail() {
			const activator = this.detailActivator;
			this.detailMovie = null;
			this.detailActivator = null;
			await this.$nextTick();
			activator?.focus({ preventScroll: true });
		},
		watchMovie(movie, activator) {
			this.playingMovie = movie;
			this.playerActivator = activator;
		},
		async closePlayer() {
			const activator = this.playerActivator;
			this.playingMovie = null;
			this.playerActivator = null;
			await this.$nextTick();
			activator?.focus({ preventScroll: true });
		},
	},
};
</script>

<template>
	<div class="movie-list" :class="{ 'has-detail': detailMovie }">
		<div ref="listPanel" class="movie-list-panel">
			<div v-if="movieListStore.state.movies.length === 0 && !movieListStore.state.loading" class="empty">Aucun film</div>
			<infinite-list v-else :store-list="movieListStore">
				<div v-for="(groupMovies, dateAdded) in moviesByGroup" :key="dateAdded" class="infinite-list-transition-item">
					<div class="list-subheader">{{ dateAddedFilter(dateAdded) }}</div>
					<transition-group name="infinite-list-transition" tag="div">
						<movie-list-item
							v-for="movie in groupMovies" :key="movie._id" :movie="movie" :compact="compact"
							:selected="detailMovie?._id === movie._id" class="infinite-list-transition-item"
							@open-detail="openDetail" @watch-movie="watchMovie"
						/>
					</transition-group>
				</div>
			</infinite-list>
		</div>
		<movie-detail
			v-if="detailMovie" :key="detailMovie._id" ref="detail" :movie="detailMovie"
			@close="closeDetail" @watch-movie="watchMovie"
		/>
		<movie-player :movie="playingMovie" @close="closePlayer" />
	</div>
</template>

<style>
.movie-list { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); overflow: hidden; }
.movie-list.has-detail { grid-template-columns: minmax(0, 1fr) min(55%, 490px); }
.movie-list-panel { min-width: 0; min-height: 0; }
.movie-list .infinite-list { height: 100%; }
/* Géométrie historique et fondu du fond de ligne (distinct de l'overlay Vuetify). */
.movie-list .v-list-item { margin-left: 16px; padding: 0 16px 0 0; min-height: 50px; transition: background-color .5s; }
.movie-list .v-list-item:hover { background-color: var(--filmotheque-over-background); }
.movie-list .v-list-item.movie-list-item-selected { background-color: #fceaea; }
.movie-list-item-text {
	appearance: none;
	display: flex; flex-direction: column; justify-content: center; width: 100%; min-width: 0; min-height: 50px;
	padding: 4px 8px 4px 13px;
	border: 0;
	border-inline-start: 3px solid transparent;
	background: transparent;
	color: inherit;
	font: inherit;
	text-align: start;
	cursor: pointer;
}
.movie-list-item-text[aria-expanded="true"] { border-inline-start-color: var(--filmotheque-primary); }
.movie-list-item-text:focus-visible { outline: 2px solid var(--filmotheque-primary); outline-offset: -2px; }
.movie-list .titre, .movie-list .file { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.movie-list .titre { font-size: 13px; font-weight: bold; }
.movie-list .file { font-size: 13px; font-size-adjust: .4; color: var(--filmotheque-text-muted); }
.movie-list .empty { padding: 0 16px; font-size: 1.5em; font-weight: bold; }
@media (max-width: 600px) {
	.movie-list.has-detail { grid-template-columns: minmax(0, 1fr); }
	/* La liste garde sa géométrie et son défilement pendant l'affichage de la fiche. */
	.movie-list.has-detail .movie-list-panel { visibility: hidden; grid-area: 1 / 1; }
	.movie-list .movie-detail { grid-area: 1 / 1; }
	.filmotheque .header:has(+ .movie-list.has-detail) .movie-list-tools-bar { display: none; }
	.filmotheque .header:has(+ .movie-list.has-detail) .profile { margin-left: auto; }
}
</style>
