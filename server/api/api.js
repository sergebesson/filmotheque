import express from "express";
import path from "node:path";
import { STATUS_CODES } from "node:http";
import expressOpenapiValidator from "express-openapi-validator";

import { OpenapiService } from "./services/openapi.service.js";
import { ModulesService } from "./services/modules.service.js";
import { exportRoute, importRoute } from "./modules/users/users.transfer-routes.js";

const { error: validationError } = expressOpenapiValidator;

export async function apiRouterFactory(context) {
	const logger = context.logger;
	// eslint-disable-next-line new-cap
	const router = express.Router();

	router.use(express.json());

	await OpenapiService.install(router);

	await new ModulesService()
		.initialize({ path: path.join(import.meta.dirname, "modules"), router, context });

	router.use(transferError({ logger }));
	router.use(OpenapiService.middlewareError({ logger }));

	routesError({ router, logger });

	return router;
}

function transferError({ logger }) {
	return (error, request, response, next) => {
		const route = request.path.toLowerCase().replace(/\/$/, "");
		const importing = request.method === importRoute.method && route === `/users${importRoute.path}`;
		const exporting = request.method === exportRoute.method && route === `/users${exportRoute.path}`;
		if ((!importing && !exporting) || response.headersSent) {
			return next(error);
		}

		const [ status, code ] = importing ? importFailure(error) : [ 500, "export_failed" ];
		// Une erreur du validateur de réponse peut survenir après le commit ou la pose de la pièce jointe.
		if (status === 500) {
			const phase = error instanceof validationError.InternalServerError ? " (response validation)" : "";
			logger.log("error", `users transfer: ${code}${phase}`);
		}
		response.removeHeader("Content-Disposition");
		return response.set("Cache-Control", "no-store").status(status).json({
			status, error_description: STATUS_CODES[status], code,
		});
	};
}

function importFailure(error) {
	switch (error.type) {
		case "entity.parse.failed":
		case "request.size.invalid": return [ 400, "invalid_json" ];
		case "entity.too.large": return [ 413, "import_too_large" ];
		case "charset.unsupported":
		case "encoding.unsupported": return [ 415, "unsupported_media_type" ];
		default: break;
	}
	if (error instanceof validationError.BadRequest) {
		return [ 400, "invalid_import" ];
	}
	if (error instanceof validationError.RequestEntityTooLarge) {
		return [ 413, "import_too_large" ];
	}
	if (error instanceof validationError.UnsupportedMediaType) {
		return [ 415, "unsupported_media_type" ];
	}
	return [ 500, "import_outcome_unknown" ];
}

function routesError({ router, logger }) {

	router.use((request, response) => response.status(404).json({
		status: 404, error_description: "Not Found",
	}));

	// eslint-disable-next-line no-unused-vars
	router.use((error, request, response, next) => {
		// Route d'erreur de json parser
		if (error.type === "entity.parse.failed") {
			return response.status(400).json({
				status: 400,
				error_description: "Bad Request",
				errors: [ { codeError: "badJson", messageError: "body is not json" } ],
			});
		}
		if (error.type === "entity.too.large") {
			return response.status(413).json({
				status: 413, error_description: "Payload Too Large",
			});
		}

		// Erreur de json-db
		if (error.reasons) {
			logger.log("error", "reasons", error.reasons);
		}

		logger.log("error", error.stack || error.message);
		response.status(500).json({
			status: 500, error_description: "Internal Server Error",
		});
	});
}
