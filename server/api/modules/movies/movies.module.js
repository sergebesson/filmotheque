import express from "express";

import { sendMoviesListWithPagination, sendMovieFile } from "./movies.middleware.js";

export const authorizedRoutes = {
	admin: [ "/initialize" ],
	all: [ "/?", "/[^/]+/(?:download|stream)" ],
};

export function routerFactory({ moviesStore, configLoader, logger }) {
	// eslint-disable-next-line new-cap
	const router = express.Router();

	router.post("/initialize", (request, response, next) => moviesStore
		.importMovies({ directory: configLoader.getValue("storage.moviesDirectory") })
		.then((result) => response.status(200).json(result))
		.catch(next),
	);

	router.get("/", sendMoviesListWithPagination({ moviesStore }));

	const movieFiles = { moviesStore, configLoader, logger };
	router.get("/:id/download", sendMovieFile(movieFiles, { download: true }));
	router.get("/:id/stream", sendMovieFile(movieFiles));

	return router;
}
