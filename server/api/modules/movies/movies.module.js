import express from "express";

import { sendMovieDetails } from "./movies.details.js";
import { recordMovieViewing, sendMoviesListWithPagination, sendMovieFile } from "./movies.middleware.js";

export const authorizedRoutes = {
	admin: [ "/initialize" ],
	all: [ "/?", "/[^/]+/(?:details|download|stream|viewing)" ],
};

export function routerFactory({ moviesStore, statisticsStore, configLoader, logger }) {
	// eslint-disable-next-line new-cap
	const router = express.Router();

	router.post("/initialize", (request, response, next) => moviesStore
		.importMovies({ directory: configLoader.getValue("storage.moviesDirectory") })
		.then((result) => response.status(200).json(result))
		.catch(next),
	);

	router.get("/", sendMoviesListWithPagination({ moviesStore }));
	router.get("/:id/details", sendMovieDetails({ moviesStore, configLoader }));

	const movieFiles = { moviesStore, statisticsStore, configLoader, logger };
	router.get("/:id/download", sendMovieFile(movieFiles, { download: true }));
	router.get("/:id/stream", sendMovieFile(movieFiles));
	router.post("/:id/viewing", recordMovieViewing(movieFiles));

	return router;
}
