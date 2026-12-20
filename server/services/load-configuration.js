import path from "node:path";
import { ConfigLoader } from "@sbesson/configuration-loader";

export class LoadConfiguration {
	#file;

	constructor(configurationFile) {
		this.#file = !configurationFile || configurationFile.startsWith("/") ?
			configurationFile :
			path.join(process.cwd(), configurationFile);
	}

	async load() {
		const configLoader = new ConfigLoader();
		const layers = [ {
			type: "file",
			file: path.join(import.meta.dirname, "../../data/configuration.json"),
		} ];
		if (this.#file) {
			layers.push({
				type: "file",
				file: this.#file,
			});
		}
		layers.push({
			type: "environment",
			mapping: {
				PORT: { type: "number", path: "server.port" },
				HOST: "server.host",
				URL_SERVER: "server.url_server",
				SSL_ENABLE: { type: "boolean", path: "server.ssl.enable" },
				MOVIES_DIR: "storage.moviesDirectory",
				DB_DIR: "storage.databaseDirectory",
				USER_FILE: "storage.usersFile",
				LOGS_LEVEL: "logs.level",
				LOGS_FILE: "logs.file",
				TMDB_API_KEY: "tmdb.apiKey",
			},
		});
		try {
			await configLoader.load(layers);
		} catch (error) {
			if (error.type !== "layer") {
				throw error;
			}
		}

		if (configLoader.hasLayersInError()) {
			// Le diagnostic détaillé du parseur peut reproduire une ligne du fichier d’instance.
			const messages = configLoader.getLayersInError().map(({ error }) => error.message);
			throw new Error("Le chargement de la configuration a rencontré une erreur", { cause: messages });
		}

		const apiKey = configLoader.getValue("tmdb.apiKey");
		if (apiKey !== undefined && typeof apiKey !== "string") {
			throw new TypeError("tmdb.apiKey doit être une chaîne de caractères");
		}

		return configLoader;
	}
}
