import _ from "lodash";
import { readFile } from "node:fs/promises";
import path from "node:path";
import fastGlob from "fast-glob";
import { load } from "js-yaml";
import swaggerParser from "swagger-parser";
import swaggerUiExpress from "swagger-ui-express";
import expressOpenapiValidator from "express-openapi-validator";

async function loadOpenapi(filename) {
	const document = load(await readFile(filename, "utf8"), { filename });
	const directory = path.dirname(filename);
	const visited = new WeakSet();

	function resolveRefs(node) {
		if (node === null || typeof node !== "object" || visited.has(node)) {
			return;
		}
		visited.add(node);

		for (const [ key, value ] of Object.entries(node)) {
			if (key === "$ref") {
				if (!value.startsWith("#")) {
					node[key] = path.join(directory, value);
				}
			} else {
				resolveRefs(value);
			}
		}
	}

	resolveRefs(document);
	return document;
}

export class OpenapiService {
	static async install(router) {

		const apiSpec = await OpenapiService.getApiSpec();

		router.use("/", swaggerUiExpress.serve);
		router.get("/", swaggerUiExpress.setup(apiSpec, {
			swaggerOptions: {
				defaultModelRendering: "model",
				displayRequestDuration: true,
				docExpansion: "none",
				filter: true,
				showCommonExtensions: true,
			},
			customCss: ".swagger-ui section.models, .swagger-ui .topbar { display: none }",
		}));

		router.use(
			expressOpenapiValidator.middleware({
				apiSpec: apiSpec,
				validateRequests: true,
				validateResponses: true,
			}),
		);
	}

	static async getApiSpec() {
		const rootFilename = path.join(import.meta.dirname, "../openapi/openapi.yml");
		const openapi = await loadOpenapi(rootFilename);

		const modulesPath = path.join(import.meta.dirname, "../modules");
		const openapiFiles = await fastGlob("./*/openapi/openapi.yml", { cwd: modulesPath });
		for (const openapiFile of openapiFiles) {
			const openapiDir = path.dirname(openapiFile);
			const filename = path.join(modulesPath, openapiFile);
			const openapiModule = await loadOpenapi(filename);
			const nameModule = path.join(openapiDir, "..");
			openapi.tags = [ ...openapi.tags, ...openapiModule.tags ];
			openapi.paths = {
				...openapi.paths,
				..._.mapKeys(
					openapiModule.paths,
					(value, openapiPath) => _.trimEnd(`/${nameModule}${openapiPath}`, "/"),
				),
			};
		}

		const apiSpec = await swaggerParser.validate(openapi);
		return apiSpec;
	}

	static middlewareError({ logger }) {
		return (error, request, response, next) => {
			if (error instanceof expressOpenapiValidator.error.BadRequest) {
				return response.status(error.status).json({
					status: error.status, error_description: error.name, errors: error.errors,
				});
			}

			if (error instanceof expressOpenapiValidator.error.Forbidden ||
					error instanceof expressOpenapiValidator.error.MethodNotAllowed ||
					error instanceof expressOpenapiValidator.error.NotFound ||
					error instanceof expressOpenapiValidator.error.RequestEntityTooLarge ||
					error instanceof expressOpenapiValidator.error.Unauthorized ||
					error instanceof expressOpenapiValidator.error.UnsupportedMediaType ||
					error instanceof expressOpenapiValidator.error.InternalServerError) {

				if (error instanceof expressOpenapiValidator.error.InternalServerError) {
					// Une erreur de validation de réponse ne doit pas être téléchargée comme le fichier attendu.
					response.removeHeader("Content-Disposition");
					logger.log("error", `openapi validator path ${ error.path }`);
					logger.log("error", "openapi validator errors", error.errors);
					logger.log("error", error.stack);
				}
				return response.status(error.status).json({
					status: error.status, error_description: error.name,
				});
			}

			next(error);
		};
	}

}
