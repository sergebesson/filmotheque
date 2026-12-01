import express from "express";
import { STATUS_CODES } from "node:http";
import path from "node:path";

import { UsersImportError, UsersMutationError } from "../../../stores/users.store.js";
import { sendUsersListWithPagination } from "./users.middleware.js";
import { exportRoute, importRoute } from "./users.transfer-routes.js";

export const authorizedRoutes = {
	admin: [ "/?", "/[^/]+", exportRoute.path, importRoute.path, "/admin/index/rebuild" ],
	all: [ "/me", "/[^/]+/avatar" ],
};

export function routerFactory({ usersStore, statisticsStore }) {
	// eslint-disable-next-line new-cap
	const router = express.Router();

	router[exportRoute.method.toLowerCase()](exportRoute.path, (request, response) => {
		response.set("Cache-Control", "no-store");
		const users = usersStore.exportUsers();
		const date = new Date().toISOString().slice(0, 10);
		// Le client exige que le nom du fichier soit entre guillemets.
		response.set("Content-Disposition", `attachment; filename="filmotheque-utilisateurs-${date}.json"`)
			.json({ format: "filmotheque-users", version: 1, users });
	});

	router[importRoute.method.toLowerCase()](importRoute.path, (request, response, next) => {
		response.set("Cache-Control", "no-store");
		return usersStore.importUsers(request.body.users, { replace: request.query.mode === "replace" })
			.then((result) => response.status(200).json(result))
			.catch((error) => {
				if (!(error instanceof UsersImportError)) {
					return next(error);
				}
				const status = [ "durability_unconfirmed", "import_not_committed" ].includes(error.code) ? 500 : 400;
				return response.status(status).json({
					status,
					error_description: STATUS_CODES[status],
					code: error.code,
					entry: error.entry,
				});
			});
	});

	router.post("/admin/index/rebuild", (request, response, next) => usersStore.rebuildLoginIndex()
		.then((result) => response.status(200).json(result))
		.catch(next),
	);

	router.get("/me", (request, response) => {
		const user = usersStore.getUserByUuid({ uuid: request.auth.uuid });
		if (user === null) {
			return response.status(401).json({
				status: 401,
				error_description: "Unauthorized",
			});
		}
		response.status(200).json(user.jsonPublic);
	});

	router.get("/", sendUsersListWithPagination({ usersStore }));

	router.head("/:name", (request, response) => {
		const user = usersStore.getUserByName({ name: request.params.name });
		if (user === null) {
			return response.sendStatus(404);
		}
		response.sendStatus(204);
	});

	router.get("/:name", (request, response) => {
		const account = usersStore.getUserWithUuidByName({ name: request.params.name });
		if (account === null) {
			return response.status(404).json({
				status: 404,
				error_description: "Not Found",
			});
		}
		const { user, uuid } = account;
		const { downloads, viewings } = statisticsStore.getUserTotals({ uuid });
		return response.set("Cache-Control", "no-store").json({
			...user.json,
			statistics: { downloads, viewings },
		});
	});

	router.post("/", (request, response, next) => usersStore.insert({
		name: request.body.name,
		password: request.body.password,
		pseudo: request.body.pseudo,
		active: request.body.active,
		description: request.body.description,
		sexe: request.body.sexe,
		avatar_id: request.body.avatar_id,
		avatar_format: request.body.avatar_format,
	})
		.then((user) => response.status(201).json(user.json))
		.catch((error) => error instanceof UsersMutationError && error.code === "user_already_exists" ?
			response.status(400).json({
				status: 400,
				error_description: "Bad Request",
				errors: [ { errorCode: "alreadyExists", message: "user already exists" } ],
			}) :
			next(error),
		),
	);

	router.patch("/:name", (request, response, next) => {
		// Express 4 peut fournir {} même sans corps : vérifier le cadrage plutôt que l’objet parsé.
		if (request.get("Content-Length") === undefined && request.get("Transfer-Encoding") === undefined) {
			return response.status(400).json({
				status: 400,
				error_description: "Bad Request",
				errors: [ {
					path: "/body", message: "must have required property 'body'", errorCode: "required.openapi.validation",
				} ],
			});
		}
		return usersStore.update({
			name: request.params.name,
			password: request.body.password,
			pseudo: request.body.pseudo,
			active: request.body.active,
			description: request.body.description,
			sexe: request.body.sexe,
			avatar_id: request.body.avatar_id,
			avatar_format: request.body.avatar_format,
		})
			.then((user) => response.status(200).json(user.json))
			.catch((error) => error instanceof UsersMutationError && error.code === "user_not_found" ?
				response.status(404).json({
					status: 404,
					error_description: "Not Found",
				}) :
				next(error),
			);
	});

	router.delete("/:name", (request, response, next) => usersStore.delete({
		name: request.params.name,
	})
		.then(() => response.sendStatus(204))
		.catch((error) => {
			if (!(error instanceof UsersMutationError)) {
				return next(error);
			}
			if (error.code === "user_not_found") {
				return response.status(404).json({
					status: 404,
					error_description: "Not Found",
				});
			}
			if (error.code === "admin_deletion_forbidden") {
				return response.status(401).json({
					status: 401,
					error_description: "Unauthorized",
				});
			}

			return next(error);
		}),
	);

	router.get("/:name/avatar", (request, response) => {
		const user = usersStore.getUserByName({ name: request.params.name });
		if (user === null) {
			return response.status(404).json({
				status: 404,
				error_description: "Not Found",
			});
		}
		const avatarFile = user.avatarFile;
		response.sendFile(path.basename(avatarFile), { root: path.dirname(avatarFile) });
	});

	return router;
}
