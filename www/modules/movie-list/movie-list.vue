<script>
import groupBy from "lodash/groupBy.js";
import MovieDetail from "./components/movie-detail.vue";
import MovieListItem from "./components/movie-list-item.vue";
import MoviePlayer from "./components/movie-player.vue";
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
		movieListStore, compact: false, selectedMovieId: null, detailMovie: null,
		playingMovie: null, keyboardPaginationPending: false,
	}),
	computed: {
		moviesByGroup() { return groupBy(this.movieListStore.state.movies, "date_added"); },
		loadedMovies() {
			const { loading, movies } = this.movieListStore.state;
			return loading ? null : movies;
		},
	},
	watch: {
		detailMovie: {
			flush: "post",
			handler() { this.restoreFocus(); },
		},
		playingMovie: {
			flush: "post",
			handler(movie) { if (!movie) { this.restoreFocus(); } },
		},
		"movieListStore.state.loading"(loading) {
			if (!loading) { this.keyboardPaginationPending = false; }
		},
		loadedMovies: {
			immediate: true,
			handler(movies) {
				if (!movies) { return; }
				const movie = movies.find(item => item._id === this.selectedMovieId) ?? movies[0];
				this.selectedMovieId = movie?._id ?? null;
				if (!this.detailMovie || this.detailMovie._id === movie?._id) { return; }
				if (movie) { this.openDetail(movie); } else { this.closeDetail(); }
			},
		},
	},
	async created() {
		if (this.movieListStore.state.movies.length === 0) { await this.movieListStore.getMovies(); }
	},
	mounted() {
		this.resizeObserver = new ResizeObserver(([entry]) => { this.compact = entry.contentRect.width < 600; });
		this.resizeObserver.observe(this.$refs.listPanel);
		document.addEventListener("keydown", this.handleDocumentKeydown);
	},
	beforeUnmount() {
		document.removeEventListener("keydown", this.handleDocumentKeydown);
		this.resizeObserver.disconnect();
	},
	methods: {
		// L'API fournit une date sans heure : minuit local, pas minuit UTC.
		dateAddedFilter(dateAdded) { return dateFormat.format(new Date(`${dateAdded}T00:00:00`)); },
		openDetail(movie) {
			this.selectedMovieId = movie._id;
			if (this.detailMovie === movie) { this.restoreFocus(); return; }
			this.detailMovie = movie;
		},
		handleDocumentKeydown(event) {
			if (event.defaultPrevented || event.isComposing || this.playingMovie) { return; }
			const fromSearch = event.target === this.navigationFocus.search;
			if (
				fromSearch && this.compact && this.selectedMovieId &&
				event.key === "ArrowDown" && event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey
			) {
				event.preventDefault();
				if (!event.repeat) {
					document.getElementById(`movie-actions-button-${this.selectedMovieId}`)?.click();
				}
				return;
			}
			// Sur mobile, la fermeture du clavier peut rendre le focus au document.
			const fromUnfocusedDetail = event.target === document.body && this.detailMovie && !this.navigationFocus.searchVisible;
			switch (event.key) {
				case "Escape":
					this.closeDetailByKey(event);
					break;
				case "ArrowUp":
				case "ArrowDown":
					if (fromSearch) { this.moveSelectionByKey(event, this.selectedMovieId); }
					else if (fromUnfocusedDetail) { this.moveSelectionByKey(event, this.detailMovie._id); }
					break;
				case "Enter":
					this.handleEnter(event, fromSearch, fromUnfocusedDetail);
					break;
			}
		},
		handleEnter(event, fromSearch, fromUnfocusedDetail) {
			if (event.repeat || event.metaKey || event.shiftKey || (event.ctrlKey && event.altKey)) { return; }
			if (event.ctrlKey || event.altKey) {
				if (!fromSearch && !fromUnfocusedDetail && !this.$el.contains(event.target)) { return; }
			} else if (!fromSearch || this.detailMovie) { return; }
			const movie = this.movieListStore.state.movies.find(item => item._id === this.selectedMovieId);
			if (!movie) { return; }
			event.preventDefault();
			if (event.ctrlKey) { this.downloadMovie(movie); }
			else if (event.altKey) { this.watchMovie(movie); }
			else { this.openDetail(movie); }
		},
		downloadMovie(movie) {
			const link = document.createElement("a");
			link.href = this.movieListStore.downloadUrl(movie._id);
			link.download = movie.file_name;
			link.hidden = true;
			document.body.append(link);
			link.click();
			link.remove();
			this.focusAfterMovieAction(movie);
		},
		moveSelectionByKey(event, movieId) {
			if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) { return; }
			this.moveSelection(movieId, event.key === "ArrowUp" ? -1 : 1, event);
		},
		moveSelection(movieId, offset, event) {
			const movies = Object.values(this.moviesByGroup).flat();
			if (movies.length === 0) { return; }
			const fromSearch = document.activeElement === this.navigationFocus.search;
			const index = movies.findIndex(movie => movie._id === movieId);
			if (index < 0 && !fromSearch) { return; }
			const next = movies[index < 0 ? 0 : index + offset];
			if (fromSearch) { event?.preventDefault(); }
			if (!next) {
				if (offset === 1 && event) { void this.loadNextPageForSelection(movieId, event); }
				return;
			}
			const button = findMovieTitleButton(next._id);
			if (!button) { return; }
			event?.preventDefault();
			button.scrollIntoView({ block: "nearest" });
			if (this.detailMovie) {
				this.openDetail(next);
			} else {
				this.selectedMovieId = next._id;
				this.restoreFocus();
			}
		},
		async loadNextPageForSelection(movieId, event) {
			const { state } = this.movieListStore;
			if (state.page >= state.totalPages) { return; }
			event.preventDefault();
			this.keyboardPaginationPending = true;
			if (getComputedStyle(this.$refs.listPanel).visibility === "visible") {
				this.$refs.infiniteList?.scrollToBottom();
			}
			if (state.loading) { return; }
			const { page, search } = state;
			const focused = document.activeElement;
			try {
				await this.movieListStore.nextPage();
			} finally {
				this.keyboardPaginationPending = false;
			}
			if (state.page > page && state.search === search && document.activeElement === focused) {
				this.moveSelection(movieId, 1);
			}
		},
		closeDetailByKey(event) {
			if (!this.detailMovie) { return; }
			if (event.target !== document.body && event.target !== this.navigationFocus.search && !this.$el.contains(event.target)) { return; }
			event.preventDefault();
			this.closeDetail();
		},
		closeDetail() {
			this.detailMovie = null;
		},
		watchMovie(movie) {
			this.playingMovie = movie;
		},
		closePlayer() {
			if (!this.playingMovie) { return; }
			this.selectedMovieId = this.detailMovie?._id ?? this.playingMovie._id;
			this.playingMovie = null;
		},
		focusAfterMovieAction(movie) {
			this.selectedMovieId = this.detailMovie?._id ?? movie._id;
			this.restoreFocus();
		},
		async restoreFocus() {
			// Attendre le montage du nouveau titre de fiche ou la fermeture du menu.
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
	<div class="movie-list" :class="{ 'has-detail': detailMovie }" @click="focusAfterContentClick">
		<div ref="listPanel" class="movie-list-panel">
			<div v-if="movieListStore.state.movies.length === 0 && !movieListStore.state.loading" class="empty">Aucun film</div>
			<infinite-list v-else ref="infiniteList" :store-list="movieListStore">
				<div v-for="(groupMovies, dateAdded) in moviesByGroup" :key="dateAdded" class="infinite-list-transition-item">
					<div class="list-subheader">{{ dateAddedFilter(dateAdded) }}</div>
					<transition-group name="infinite-list-transition" tag="div">
						<movie-list-item
							v-for="movie in groupMovies" :key="movie._id" :movie="movie" :compact="compact"
							:selected="selectedMovieId === movie._id" :expanded="detailMovie?._id === movie._id"
							class="infinite-list-transition-item"
							@open-detail="openDetail" @move-selection="moveSelectionByKey($event, movie._id)"
						/>
					</transition-group>
				</div>
			</infinite-list>
		</div>
		<div v-if="detailMovie" class="movie-list-detail-panel">
			<movie-detail
				:key="detailMovie._id" :movie="detailMovie"
				@close="closeDetail" @swipe="moveSelection(detailMovie._id, $event)"
				@keydown.up="moveSelectionByKey($event, detailMovie._id)" @keydown.down="moveSelectionByKey($event, detailMovie._id)"
			/>
			<div v-if="keyboardPaginationPending" class="movie-list-page-loading" role="status">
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
/* Au clavier, le défilement doit viser la position finale des lignes entrantes. */
.movie-list:has(:focus-visible) .infinite-list-transition-enter-from,
.header:has(.movie-list-tools-bar input:focus) + .movie-list .infinite-list-transition-enter-from { transform: none; }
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
