import express from "express";
import _ from "lodash";

export const authorizedRoutes = {
	admin: [ "/movies/?", "/users/?" ],
};

export function routerFactory({ statisticsStore }) {
	// eslint-disable-next-line new-cap
	const router = express.Router();

	router.get("/movies", (request, response) => {
		const movies = statisticsStore.getMovieStatistics();
		return sendPage(request, response, movies, "movies", [ "title", "themoviedb_id" ]);
	});
	router.get("/users", (request, response) => {
		const users = statisticsStore.getUserStatistics();
		return sendPage(request, response, users, "users", [ "pseudo", "name" ]);
	});

	return router;
}

function sendPage(request, response, entries, collection, tieBreakers) {
	const { page, page_size: pageSize } = request.query;
	const sorted = _.orderBy(entries, [ "total", ...tieBreakers ], [ "desc", "asc", "asc" ]);
	const start = (page - 1) * pageSize;
	return response.set("Cache-Control", "no-store").json({
		page,
		page_size: pageSize,
		total_pages: Math.ceil(entries.length / pageSize),
		[`total_${collection}`]: entries.length,
		[collection]: sorted.slice(start, start + pageSize),
	});
}
