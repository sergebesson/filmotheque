import express from "express";
import expressBasicAuth from "express-basic-auth";

export async function authentificationRouterFactory({ usersStore }) {
	// eslint-disable-next-line new-cap
	const router = express.Router();

	router.use((request, response, next) => expressBasicAuth({
		authorizer: (name, password) => {
			const uuid = usersStore.authenticate({ name, password });
			if (uuid === null) {
				return false;
			}
			request.auth.uuid = uuid;
			return true;
		},
		challenge: true,
	})(request, response, next));

	return router;
}
