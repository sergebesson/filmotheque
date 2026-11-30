import express from "express";

export const authorizedRoutes = {
	all: [ "/?" ],
};

export function routerFactory({ infosStore }) {

	// eslint-disable-next-line new-cap
	const router = express.Router();

	router.get("/", (request, response, next) => infosStore.get()
		.then((infos) => response.status(200).json(infos))
		.catch(next),
	);

	return router;
}
