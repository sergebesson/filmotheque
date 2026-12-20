import { test, expect } from "@playwright/test";
import { reactive } from "vue";
import { infosStore } from "../stores/infos.store.js";
import { createStatisticsListStore } from "../stores/statistics-list.store.js";
import { movieListStore } from "../stores/movie-list.store.js";
import { userListStore } from "../stores/user-list.store.js";
import { eventBus, eventName } from "../eventBus.js";

for (const [store, field, first, second] of [
	[movieListStore, "movies", { _id: "17", title: "Été + mer" }, { _id: "3", title: "Suite" }],
	[userListStore, "users", { name: "élise" }, { name: "bruno" }],
]) {
	test(`${field} : une ancienne recherche ne modifie ni les résultats ni le chargement en cours`, async () => {
		const originalState = { ...store.state };
		const originalFetch = globalThis.fetch;
		const originalDocument = globalThis.document;
		const errors = [];
		const onError = event => errors.push(event);
		eventBus.on(eventName.ERROR, onError);
		globalThis.document = { baseURI: "http://filmotheque.test/" };
		const pending = new Map();
		globalThis.fetch = url => new Promise(resolve => pending.set(url.searchParams.get("search"), resolve));
		const response = item => Response.json({ page: 1, total_pages: 2, [field]: [item] });
		try {
			for (const currentFirst of [false, true]) {
				for (const oldResponse of [response(first), new Response(null, { status: 503 })]) {
					const a = store.setSearch("A");
					const b = store.setSearch("B");
					if (currentFirst) {
						pending.get("B")(response(second));
						await b;
					}
					pending.get("A")(oldResponse);
					await a;
					expect(store.state.loading).toBe(!currentFirst);
					expect(store.state.failed).toBe(false);
					if (!currentFirst) {
						pending.get("B")(response(second));
						await b;
					}
					expect(store.state[field]).toEqual([second]);
					expect(store.canLoadNextPage).toBe(true);
				}
			}
			expect(errors).toEqual([]);
		} finally {
			Object.assign(store.state, originalState);
			eventBus.off(eventName.ERROR, onError);
			globalThis.fetch = originalFetch;
			if (originalDocument === undefined) { delete globalThis.document; }
			else { globalThis.document = originalDocument; }
		}
	});

	test(`${field} : seule une erreur de première page efface les résultats`, async () => {
		const originalState = { ...store.state };
		const originalFetch = globalThis.fetch;
		const originalDocument = globalThis.document;
		globalThis.document = { baseURI: "http://filmotheque.test/" };
		globalThis.fetch = async () => Response.json({ page: 1, total_pages: 3, [field]: [first] });
		try {
			await store.setSearch("A");
			if (field === "movies") { store.openDetail(); }
			globalThis.fetch = async () => new Response(null, { status: 503 });
			await store.nextPage();
			expect(store.state.failed).toBe(true);
			expect(store.state[field]).toEqual([first]);
			expect(store.state.totalPages).toBe(3);
			if (field === "movies") { expect(store.state.detailOpened).toBe(true); }

			const search = store.setSearch("B");
			expect(store.state[field]).toEqual([first]);
			await search;
			expect(store.state).toMatchObject({
				search: "B", failed: true, loading: false, page: 1, totalPages: 1, [field]: [],
			});
			expect(store.canLoadNextPage).toBe(false);
			if (field === "movies") {
				expect(store.state.selectedMovie).toBeNull();
				expect(store.state.detailOpened).toBe(false);
			}

			globalThis.fetch = async () => Response.json({ page: 1, total_pages: 1, [field]: [second] });
			await store.setSearch("C");
			expect(store.state.failed).toBe(false);
			expect(store.state[field]).toEqual([second]);
		} finally {
			Object.assign(store.state, originalState);
			globalThis.fetch = originalFetch;
			if (originalDocument === undefined) { delete globalThis.document; }
			else { globalThis.document = originalDocument; }
		}
	});

	test(`${field} : recherche attendable, pagination et erreur consommée`, async () => {
		const originalFetch = globalThis.fetch;
		const originalDocument = globalThis.document;
		const originalState = { ...store.state };
		const requests = [];
		const errors = [];
		let respond;
		const onError = event => errors.push(event.message);
		eventBus.on(eventName.ERROR, onError);
		globalThis.document = { baseURI: "http://filmotheque.test/" };
		globalThis.fetch = url => {
			requests.push(url);
			return new Promise(resolve => { respond = resolve; });
		};
		const response = (page, items) => new Response(JSON.stringify({
			page, total_pages: 2, [field]: items,
		}), { headers: { "content-type": "application/json" } });
		try {
			const special = "été + & ? #";
			const search = store.setSearch(special);
			expect(store.fullList).toBe(false);
			expect(store.canLoadNextPage).toBe(false);
			expect(store.state.search).toBe(special);
			expect(store.state.loading).toBe(true);
			expect(requests[0].pathname).toBe(`/api/${field}`);
			expect(requests[0].searchParams.get("search")).toBe(special);
			expect(requests[0].searchParams.get("page")).toBe("1");
			await store.nextPage();
			expect(requests).toHaveLength(1);
			respond(response(1, [first]));
			await search;
			expect(store.fullList).toBe(false);
			expect(store.canLoadNextPage).toBe(true);
			expect(store.state[field]).toEqual([first]);
			expect(store.state.loading).toBe(false);
			const next = store.nextPage();
			expect(store.fullList).toBe(false);
			expect(store.canLoadNextPage).toBe(false);
			expect(requests[1].searchParams.get("page")).toBe("2");
			expect(requests[1].searchParams.get("search")).toBe(special);
			respond(response(2, [second]));
			await next;
			expect(store.fullList).toBe(true);
			expect(store.canLoadNextPage).toBe(false);
			expect(store.state[field]).toEqual([first, second]);
			expect(store.state.page).toBe(2);
			if (field === "movies") {
				expect(store.state.selectedMovie).toBe(store.state.movies[0]);
				store.nextSelectedMovie();
				expect(store.state.selectedMovie).toBe(store.state.movies[1]);
			}
			await store.nextPage();
			expect(requests).toHaveLength(2);
			const clear = store.setSearch("");
			expect(requests[2].searchParams.has("search")).toBe(false);
			expect(requests[2].searchParams.get("page")).toBe("1");
			respond(response(1, []));
			await clear;
			expect(store.state[field]).toEqual([]);
			if (field === "movies") { expect(store.state.selectedMovie).toBeNull(); }
			expect(store.state.page).toBe(1);
			expect(store.state.search).toBe("");
			const failure = store.nextPage();
			respond(new Response("Indisponible", { status: 503 }));
			await expect(failure).resolves.toBeUndefined();
			expect(store.state.loading).toBe(false);
			expect(store.state.failed).toBe(true);
			expect(store.state.page).toBe(1);
			expect(store.state.totalPages).toBe(2);
			expect(store.fullList).toBe(false);
			expect(store.canLoadNextPage).toBe(false);
			await store.nextPage();
			expect(requests).toHaveLength(4);
			expect(errors).toEqual([field === "movies" ?
				"Impossible de récupérer la liste des films" : "Impossible de récupérer la liste des utilisateurs"]);
			const recovery = store.setSearch(special);
			expect(store.state.failed).toBe(false);
			respond(response(1, [first]));
			await recovery;
			expect(store.canLoadNextPage).toBe(true);
			if (field === "users") {
				const refresh = store.update();
				expect(store.state.updating).toBe(true);
				expect(store.state.loading).toBe(false);
				respond(new Response('{"error_description":"Refus"}', {
					status: 403, headers: { "content-type": "application/json" },
				}));
				await expect(refresh).rejects.toMatchObject({ response: { status: 403, data: { error_description: "Refus" } } });
				expect(store.state.updating).toBe(false);
				expect(store.state.users).toEqual([first]);
				expect(store.state.search).toBe(special);
				expect(errors).toEqual(["Impossible de récupérer la liste des utilisateurs"]);
			}
		} finally {
			Object.assign(store.state, originalState);
			eventBus.off(eventName.ERROR, onError);
			globalThis.fetch = originalFetch;
			if (originalDocument === undefined) { delete globalThis.document; }
			else { globalThis.document = originalDocument; }
		}
	});
}

test("films : la fiche suit la sélection et se ferme sans résultat", () => {
	const store = movieListStore;
	try {
		store.replaceMovies([{ _id: "1" }, { _id: "2" }]);
		expect(store.state.detailOpened).toBe(false);
		store.openDetail();
		store.nextSelectedMovie();
		expect(store.state.detailOpened).toBe(true);
		store.closeDetail();
		expect(store.state.detailOpened).toBe(false);
		expect(store.state.selectedMovie).toBe(store.state.movies[1]);

		store.openDetail();
		store.replaceMovies([]);
		expect(store.state.detailOpened).toBe(false);
		store.openDetail();
		expect(store.state.detailOpened).toBe(false);
	} finally {
		store.replaceMovies([]);
	}
});

test("films : sélection, limites et remplacement des résultats", () => {
	const store = movieListStore;
	const first = { _id: "1" };
	const second = { _id: "2" };
	const third = { _id: "3" };
	try {
		store.replaceMovies([first, second, third]);
		expect(store.state.selectedMovie).toBe(store.state.movies[0]);
		store.prevSelectedMovie();
		expect(store.state.selectedMovie).toBe(store.state.movies[0]);
		store.nextSelectedMovie();
		expect(store.state.selectedMovie).toBe(store.state.movies[1]);

		store.replaceMovies([third, first, { ...second }]);
		expect(store.state.selectedMovie).toBe(store.state.movies[2]);
		store.nextSelectedMovie();
		expect(store.state.selectedMovie).toBe(store.state.movies[2]);
		store.prevSelectedMovie();
		expect(store.state.selectedMovie).toBe(store.state.movies[1]);
		store.prevSelectedMovie();
		expect(store.state.selectedMovie).toBe(store.state.movies[0]);

		store.replaceMovies([second]);
		expect(store.state.selectedMovie).toBe(store.state.movies[0]);
		store.replaceMovies([]);
		expect(store.state.selectedMovie).toBeNull();
		store.nextSelectedMovie();
		expect(store.state.selectedMovie).toBeNull();
	} finally {
		store.replaceMovies([]);
	}
});

test("films : la sélection charge la page suivante sauf si un chargement est en cours", async () => {
	const store = movieListStore;
	const originalFetch = globalThis.fetch;
	const originalDocument = globalThis.document;
	const originalState = { ...store.state };
	const pages = [];
	globalThis.document = { baseURI: "http://filmotheque.test/" };
	globalThis.fetch = async url => {
		const page = Number(url.searchParams.get("page"));
		pages.push(page);
		return Response.json({ page, total_pages: 4, movies: [{ _id: String(page) }] });
	};
	try {
		await store.setSearch("film");
		store.nextSelectedMovie();
		expect(store.state.loading).toBe(true);
		expect(store.loadingAtEnd).toBe(true);
		store.nextSelectedMovie();
		expect(pages).toEqual([1, 2]);
		await expect.poll(() => store.state.selectedMovie?._id).toBe("2");
		expect(store.state.loading).toBe(false);
		expect(store.loadingAtEnd).toBe(false);

		const scrolling = store.nextPage();
		store.nextSelectedMovie();
		expect(pages).toEqual([1, 2, 3]);
		await scrolling;
		expect(store.state.selectedMovie).toBe(store.state.movies[1]);
		store.nextSelectedMovie();
		expect(store.state.selectedMovie).toBe(store.state.movies[2]);

		// Revenir au film précédent pendant le chargement conserve ce choix.
		store.nextSelectedMovie();
		expect(store.loadingAtEnd).toBe(true);
		store.prevSelectedMovie();
		expect(store.state.selectedMovie).toBe(store.state.movies[1]);
		expect(store.loadingAtEnd).toBe(false);
		await expect.poll(() => store.state.page).toBe(4);
		expect(store.state.selectedMovie).toBe(store.state.movies[1]);
		store.nextSelectedMovie();
		expect(store.state.selectedMovie).toBe(store.state.movies[2]);
		store.nextSelectedMovie();
		expect(store.state.selectedMovie).toBe(store.state.movies[3]);
		store.nextSelectedMovie();
		expect(store.state.selectedMovie).toBe(store.state.movies[3]);
		expect(pages).toEqual([1, 2, 3, 4]);
	} finally {
		Object.assign(store.state, originalState);
		globalThis.fetch = originalFetch;
		if (originalDocument === undefined) { delete globalThis.document; }
		else { globalThis.document = originalDocument; }
	}
});

test("films : tout charger efface la recherche et conserve la sélection", async () => {
	const store = movieListStore;
	const originalState = { ...store.state };
	const originalInfos = infosStore.state.infos;
	const originalFetch = globalThis.fetch;
	const originalDocument = globalThis.document;
	globalThis.document = { baseURI: "http://filmotheque.test/" };
	const requests = [];
	globalThis.fetch = async url => {
		requests.push(url);
		return Response.json({ page: 1, total_pages: 1, movies: [{ _id: "1" }, { _id: "2" }] });
	};
	try {
		infosStore.state.infos = { number_of_movies: 2 };
		store.state.search = "film";
		store.replaceMovies([{ _id: "2" }]);
		await store.getAllMovies();
		expect(requests).toHaveLength(1);
		expect(Object.fromEntries(requests[0].searchParams)).toEqual({ page: "1", page_size: "2", sort: "date-added" });
		expect(store.state.search).toBe("");
		expect(store.state.selectedMovie).toBe(store.state.movies[1]);
		expect(store.fullList).toBe(true);
	} finally {
		Object.assign(store.state, originalState);
		infosStore.state.infos = originalInfos;
		globalThis.fetch = originalFetch;
		if (originalDocument === undefined) { delete globalThis.document; }
		else { globalThis.document = originalDocument; }
	}
});

test("statistiques : dédoublonnage des pages et remplacement au rechargement", async () => {
	const store = reactive(createStatisticsListStore("users", "name"));
	const originalFetch = globalThis.fetch;
	const originalDocument = globalThis.document;
	globalThis.document = { baseURI: "http://filmotheque.test/" };
	globalThis.fetch = async url => {
		const page = Number(url.searchParams.get("page"));
		const users = page === 1 ? [{ name: "alice" }] : [{ name: "alice" }, { name: "bruno" }];
		return Response.json({ page, total_pages: 2, users });
	};
	try {
		await store.nextPage();
		await store.nextPage();
		expect(store.state.rows).toEqual([{ name: "alice" }, { name: "bruno" }]);
		await store.loadPage();
		expect(store.state.rows).toEqual([{ name: "alice" }]);
		globalThis.fetch = async () => new Response(null, { status: 503 });
		await store.loadPage();
		expect(store.state.failed).toBe(true);
		expect(store.state.rows).toEqual([]);
		expect(store.ids.size).toBe(0);
	} finally {
		globalThis.fetch = originalFetch;
		if (originalDocument === undefined) { delete globalThis.document; }
		else { globalThis.document = originalDocument; }
	}
});

test("statistiques : listes indépendantes par collection et par ouverture", async () => {
	const errors = [];
	const onError = event => errors.push(event);
	eventBus.on(eventName.ERROR, onError);
	const originalFetch = globalThis.fetch;
	const originalDocument = globalThis.document;
	globalThis.document = { baseURI: "http://filmotheque.test/" };
	const paths = [];
	globalThis.fetch = async url => {
		paths.push(url.pathname);
		const collection = url.pathname.split("/").at(-1);
		expect(url.searchParams.get("page")).toBe("1");
		expect(url.searchParams.get("page_size")).toBe("30");
		return Response.json({ page: 1, total_pages: 1, [collection]: [{ id: 1 }] });
	};
	try {
		const movies = createStatisticsListStore("movies", "id");
		const users = createStatisticsListStore("users", "id");
		expect(movies.canLoadNextPage).toBe(true);
		const loading = movies.nextPage();
		expect(movies.fullList).toBe(false);
		expect(movies.canLoadNextPage).toBe(false);
		await loading;
		expect(movies.fullList).toBe(true);
		expect(movies.canLoadNextPage).toBe(false);
		expect(movies.state.rows).toEqual([{ id: 1 }]);
		expect(users.state.page).toBe(0);
		const fetchPage = globalThis.fetch;
		globalThis.fetch = async () => new Response(null, { status: 503 });
		await users.nextPage();
		expect(users.state.failed).toBe(true);
		expect(users.state.loading).toBe(false);
		expect(users.fullList).toBe(false);
		expect(users.canLoadNextPage).toBe(false);
		expect(errors).toMatchObject([{
			message: "Impossible de récupérer les statistiques", error: { response: { status: 503 } },
		}]);
		globalThis.fetch = fetchPage;
		await users.nextPage();
		expect(paths).toEqual(["/api/statistics/movies"]);
		const reopened = createStatisticsListStore("users", "id");
		await reopened.nextPage();
		expect(reopened.fullList).toBe(true);
		expect(paths).toEqual(["/api/statistics/movies", "/api/statistics/users"]);
		expect(reopened.state.rows).toEqual([{ id: 1 }]);
		expect(createStatisticsListStore("movies", "id").state.rows).toEqual([]);
	} finally {
		eventBus.off(eventName.ERROR, onError);
		globalThis.fetch = originalFetch;
		if (originalDocument === undefined) { delete globalThis.document; }
		else { globalThis.document = originalDocument; }
	}
});
