// @ts-check
import { movieService } from "../services/movie.service.js";
import { infosStore } from "./infos.store.js";
import { AbstractListStore } from "./abstract-list.store.js";

/** @typedef {import("../services/movie.service.js").Movie} Movie */
/** @typedef {import("../services/movie.service.js").MoviePage} MoviePage */
/** @typedef {{movies: Movie[], selectedMovie: Movie | null, detailOpened: boolean}} MovieState */

/** @extends {AbstractListStore<MoviePage, MovieState>} */
class MovieListStore extends AbstractListStore {
	constructor() {
		super({ movies: [], selectedMovie: null, detailOpened: false });
	}

	/** @override */
	get errorMessage() { return "Impossible de récupérer la liste des films"; }

	get loadingAtEnd() {
		const { loading, movies, page, totalPages, selectedMovie } = this.state;
		return loading && page < totalPages && selectedMovie === movies.at(-1);
	}

	/**
	 * @override
	 * @param {import("./abstract-list.store.js").ListQuery} params
	 */
	fetchPage(params) {
		return movieService.getMovies({ ...params, sort: "date-added" });
	}

	/**
	 * @override
	 * @param {MoviePage} data
	 */
	applyPage(data) {
		if (data.page === 1) { this.replaceMovies(data.movies); }
		else { this.state.movies = this.state.movies.concat(data.movies); }
	}

	/** @override */
	clearList() { this.replaceMovies([]); }

	/** @param {Movie | null} movie */
	selectMovie(movie) {
		this.state.selectedMovie = movie;
		if (!movie) { this.closeDetail(); }
	}

	openDetail() {
		if (this.state.selectedMovie) { this.state.detailOpened = true; }
	}

	closeDetail() {
		this.state.detailOpened = false;
	}

	nextSelectedMovie() {
		if (this.moveSelection(1)) { return; }
		const { movies, selectedMovie, page, search } = this.state;
		if (!this.canLoadNextPage || !selectedMovie || selectedMovie._id !== movies.at(-1)?._id) { return; }
		void this.nextPage().then(() => {
			if (this.state.page === page + 1 && this.state.search === search &&
				this.state.selectedMovie === selectedMovie) {
				this.moveSelection(1);
			}
		});
	}

	prevSelectedMovie() {
		this.moveSelection(-1);
	}

	/**
	 * L'API trie les films par date puis par titre, dans l'ordre des lignes affichées.
	 * @param {1 | -1} offset
	 */
	moveSelection(offset) {
		const { movies, selectedMovie } = this.state;
		if (!selectedMovie) { return false; }
		const index = movies.findIndex(movie => movie._id === selectedMovie._id);
		if (index < 0) { return false; }
		const movie = movies[index + offset];
		if (!movie) { return false; }
		this.selectMovie(movie);
		return true;
	}

	/** @param {Movie[]} movies */
	replaceMovies(movies) {
		const id = this.state.selectedMovie?._id;
		this.state.movies = movies;
		this.selectMovie(movies.find(movie => movie._id === id) ?? movies[0] ?? null);
	}

	/** Vide immédiatement les films et la recherche, puis charge tous les films en une requête. */
	async getAllMovies() {
		this.state.movies = [];
		this.state.search = "";
		await this.loadPage(1, Math.max(1, infosStore.state.infos.number_of_movies ?? 0));
	}
}

export const movieListStore = new MovieListStore();
