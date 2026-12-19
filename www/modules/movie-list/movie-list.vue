<script>
import groupBy from "lodash/groupBy.js";
import MovieDetail from "./components/movie-detail.vue";
import MovieListItem from "./components/movie-list-item.vue";
import MoviePlayer from "./components/movie-player.vue";
import { movieService } from "../../services/movie.service.js";
import { movieListStore } from "../../stores/movie-list.store.js";

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });

function findMovieTitleButton(movieId) {
	return document.getElementById(`movie-title-${movieId}`)?.closest("button");
}

export default {
	components: { MovieDetail, MovieListItem, MoviePlayer },
	inject: ["navigationFocus"],
	provide() {
		return {
			movieActions: {
				download: this.downloadMovie,
				watch: this.watchMovie,
			},
		};
	},
	data: () => ({
		movieListStore, compact: false, playingMovie: null,
	}),
	computed: {
		moviesByGroup() { return groupBy(this.movieListStore.state.movies, "date_added"); },
		selectedMovie() { return this.movieListStore.state.selectedMovie; },
		detailOpened() { return this.movieListStore.state.detailOpened; },
	},
	watch: {
		detailOpened: "restoreFocus",
		selectedMovie: {
			flush: "post",
			handler(movie, previous) {
				if (!movie) { return; }
				// Après une recherche, infinite-list ramène les nouveaux résultats en haut.
				if (previous && this.movieListStore.state.movies.includes(previous)) {
					this.revealSelectedMovie();
				}
				this.restoreFocus();
			},
		},
		playingMovie: {
			flush: "post",
			handler(movie) { if (!movie) { this.restoreFocus(); } },
		},
	},
	async created() {
		this.movieListStore.selectMovie(this.movieListStore.state.movies[0] ?? null);
		if (this.movieListStore.state.movies.length === 0) { await this.movieListStore.loadPage(); }
	},
	mounted() {
		this.resizeObserver = new ResizeObserver(([entry]) => { this.compact = entry.contentRect.width < 600; });
		this.resizeObserver.observe(this.$refs.listPanel);
		document.addEventListener("keydown", this.handleDocumentKeydown);
	},
	beforeUnmount() {
		document.removeEventListener("keydown", this.handleDocumentKeydown);
		this.resizeObserver.disconnect();
		this.movieListStore.closeDetail();
	},
	methods: {
		// L'API fournit une date sans heure : minuit local, pas minuit UTC.
		dateAddedFilter(dateAdded) { return dateFormat.format(new Date(`${dateAdded}T00:00:00`)); },
		handleDocumentKeydown(event) {
			if (event.defaultPrevented || event.isComposing || this.playingMovie) { return; }
			if (event.metaKey || event.shiftKey) { return; }
			const { key, ctrlKey, altKey } = event;

			const target = this.navigationFocus.getTarget(event.target);
			const movie = this.selectedMovie;
			if (!target || !movie) { return; }

			const shortcut = (ctrlKey ? "Ctrl+" : "") + (altKey ? "Alt+" : "") + key;
			if (event.repeat && !["ArrowUp", "ArrowDown"].includes(shortcut)) { return; }
			switch (shortcut) {
				case "Escape":
					this.movieListStore.closeDetail();
					break;
				case "Enter":
					if (target !== "search") { return; }
					this.movieListStore.openDetail();
					break;
				case "Ctrl+Enter":
					this.downloadMovie(movie);
					break;
				case "Alt+Enter":
					this.watchMovie(movie);
					break;
				case "Alt+ArrowDown":
					if (target !== "search" || !this.compact) { return; }
					document.getElementById(`movie-actions-button-${movie._id}`)?.click();
					break;
				case "ArrowUp":
					this.movieListStore.prevSelectedMovie();
					break;
				case "ArrowDown":
					this.movieListStore.nextSelectedMovie();
					break;
				default:
					return;
			}
			event.preventDefault();
		},
		downloadMovie(movie) {
			const link = document.createElement("a");
			link.href = movieService.downloadUrl(movie._id);
			link.download = movie.file_name;
			link.hidden = true;
			document.body.append(link);
			link.click();
			link.remove();
			this.restoreFocus();
		},
		revealSelectedMovie() {
			if (!this.selectedMovie) { return; }
			findMovieTitleButton(this.selectedMovie._id)?.scrollIntoView({ block: "nearest" });
		},
		watchMovie(movie) {
			this.playingMovie = movie;
		},
		closePlayer() {
			this.playingMovie = null;
		},
		async restoreFocus() {
			await this.$nextTick();
			if (!this.playingMovie) { this.navigationFocus.focus(); }
		},
		focusAfterContentClick(event) {
			if (event.target.closest("a, button, input")) { return; }
			this.restoreFocus();
		},
	},
};
</script>

<template>
	<div class="movie-list" :class="{ 'has-detail': detailOpened }" @click="focusAfterContentClick">
		<div ref="listPanel" class="movie-list-panel">
			<div v-if="movieListStore.state.movies.length === 0 && !movieListStore.state.loading" class="empty">
				{{ movieListStore.state.failed ? "Liste indisponible" : "Aucun film" }}
			</div>
			<infinite-list v-else :store-list="movieListStore">
				<div v-for="(groupMovies, dateAdded) in moviesByGroup" :key="dateAdded" class="infinite-list-transition-item">
					<div class="list-subheader">{{ dateAddedFilter(dateAdded) }}</div>
					<transition-group name="infinite-list-transition" tag="div">
						<movie-list-item
							v-for="movie in groupMovies" :key="movie._id" :movie="movie" :compact="compact"
							class="infinite-list-transition-item"
						/>
					</transition-group>
				</div>
			</infinite-list>
		</div>
		<div v-if="detailOpened && selectedMovie" class="movie-list-detail-panel">
			<movie-detail :key="selectedMovie._id" />
			<div v-if="movieListStore.loadingAtEnd" class="movie-list-page-loading" role="status">
				Chargement des films suivants…
				<spinner :animate="true" aria-hidden="true" />
			</div>
		</div>
		<movie-player :movie="playingMovie" @close="closePlayer" />
	</div>
</template>

<style>
.movie-list { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); overflow: hidden; }
.movie-list.has-detail { grid-template-columns: minmax(0, 1fr) min(55%, 490px); }
.movie-list-panel { grid-area: 1 / 1; min-width: 0; min-height: 0; }
.movie-list .infinite-list { height: 100%; }
.movie-list-detail-panel {
	grid-area: 1 / 2;
	position: relative;
	display: grid;
	grid-template-rows: minmax(0, 1fr);
	min-width: 0;
	min-height: 0;
}
.movie-list-page-loading {
	position: absolute;
	inset-inline: 0;
	bottom: 12px;
	width: max-content;
	max-width: calc(100% - 24px);
	z-index: 2;
	margin-inline: auto;
	padding: 8px 12px;
	border: 1px solid var(--filmotheque-text-light);
	border-radius: 8px;
	background: rgb(var(--v-theme-surface));
	box-shadow: 0 2px 6px #3e27142e;
	font-size: .875rem;
	text-align: center;
	pointer-events: none;
}
.movie-list-page-loading .spinner { height: 8px; margin: 4px 12px 0; width: calc(100% - 34px); }
/* Les lignes redeviennent visibles immédiatement pour recevoir le focus. */
.movie-list .infinite-list-transition-item { transition-property: opacity, transform; }
/* Garder la ligne sélectionnée et son groupe à leur position finale pour scrollIntoView(). */
.movie-list .infinite-list-transition-enter-active:has([aria-current="true"]) {
	transform: none;
	transition-property: opacity;
}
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
	.movie-list.has-detail .movie-list-panel { visibility: hidden; pointer-events: none; }
	.movie-list-detail-panel { grid-column: 1; }
	.filmotheque .header:has(+ .movie-list.has-detail) .movie-list-tools-bar { display: none; }
	.filmotheque .header:has(+ .movie-list.has-detail) .profile { margin-left: auto; }
}
@media (max-width: 600px) and (prefers-reduced-motion: no-preference) {
	/* Seul le panneau entrant apparaît en fondu. */
	.movie-list-panel { transition: opacity .18s ease-out; }
	.movie-list.has-detail .movie-list-panel { opacity: 0; transition: none; }
	.movie-list .movie-detail { animation: movie-detail-enter .18s ease-out; }
}
@keyframes movie-detail-enter {
	from { opacity: 0; }
	to { opacity: 1; }
}
</style>
