/* eslint-disable no-console */

import http from "node:http";
import https from "node:https";
import express from "express";
import compression from "compression";
import favicon from "serve-favicon";
import fs from "node:fs";
import fastGlob from "fast-glob";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { LoadConfiguration } from "./services/load-configuration.js";
import { Logger } from "./services/logger.js";
import { Database } from "./services/database.js";

import { publicRouterFactory } from "./public/public.js";
import { authentificationRouterFactory } from "./authentification/authentification.js";
import { staticRouterFactory } from "./static/static.js";
import { apiRouterFactory } from "./api/api.js";

const storeInstances = Symbol("storeInstances");

export class Server {
	#logger = null;
	#configuration = null;
	#app = express();
	server = null;
	context = null;
	#closing = null;
	#startPromise = null;
	#stopPromise = null;
	#handleExitSignalBind = () => this.#handleExitSignal();
	#handleReloadSignalBind = () => this.#handleReloadSignal();

	static async createServerAndStart(configurationFile) {
		const server = new Server();
		await server.initialize(configurationFile);
		try {
			await server.start();
			return server;
		} catch (error) {
			return Server.#closeAfterFailure(error, () => server.close());
		}
	}

	async initialize(configurationFile) {
		const context = await Server.initializeContext({ configurationFile });
		this.context = context;
		this.#logger = context.logger;

		try {
			this.#configuration = context.configLoader.getValue("server");
			this.#app.use(compression());
			this.#app.use((request, response, next) =>
				this.#checkUrlServerMiddleware(request, response, next));
			const clientDirectory = path.join(import.meta.dirname, "../www/dist");
			this.#app.use(favicon(path.join(clientDirectory, "filmotheque.ico")));
			this.#app.use(publicRouterFactory(context));
			this.#app.use(await authentificationRouterFactory(context));
			this.#app.use(staticRouterFactory(context, clientDirectory));
			this.#app.use("/api", await apiRouterFactory(context));

			// Route d'erreur
			this.#app.use((error, request, response, next) =>
				this.#errorMiddleware(error, request, response, next));
		} catch (error) {
			return Server.#closeAfterFailure(error, () => this.close());
		}
	}

	static async initializeContext({ configurationFile }) {
		const loadConfiguration = new LoadConfiguration(configurationFile);
		const configLoader = await loadConfiguration.load();

		const logger = new Logger(configLoader.getValue("logs")).getLogger();
		const loggedConfiguration = configLoader.config;
		delete loggedConfiguration.tmdb;
		logger.log("info", "Configuration", loggedConfiguration);

		const context = {
			configLoader,
			logger,
			database: await Database.open({ configLoader }),
			[storeInstances]: [],
		};

		try {
			const files = await fastGlob("stores/*.store.js", { cwd: import.meta.dirname });
			const stores = Object.fromEntries(await Promise.all(files.map(async(file) => {
				const storeName = path.basename(file, ".js")
					.replace(/[.-]+(.)/g, (match, character) => character.toUpperCase());
				const storeUrl = pathToFileURL(path.join(import.meta.dirname, file));
				return [ storeName, await import(storeUrl.href) ];
			})));
			for (const [ storeName, store ] of Object.entries(stores)) {
				const Store = store[storeName.charAt(0).toUpperCase() + storeName.slice(1)];
				const instance = new Store(context);
				context[storeName] = instance;
				context[storeInstances].push(instance);
			}
			const results = await Promise.allSettled(context[storeInstances]
				.map(async(store) => store.initialize()));
			const failure = results.find((result) => result.status === "rejected");
			if (failure) {
				throw failure.reason;
			}
			return context;
		} catch (error) {
			return Server.#closeAfterFailure(error, () => Server.#closeContext(context));
		}
	}

	static async #closeAfterFailure(error, close) {
		try {
			await close();
		} catch (cleanupError) {
			throw new AggregateError([ error, cleanupError ], `${error.message} (échec du nettoyage)`, {
				cause: error,
			});
		}
		throw error;
	}

	static async #closeContext(context) {
		const results = await Promise.allSettled(context[storeInstances].map(async(store) => {
			if (typeof store.close === "function") {
				await store.close();
			}
		}));
		const errors = results.filter(result => result.status === "rejected").map(result => result.reason);
		try {
			await context.database.close();
		} catch (error) {
			errors.push(error);
		}
		if (errors.length === 1) {
			throw errors[0];
		}
		if (errors.length > 1) {
			throw new AggregateError(errors, "Plusieurs erreurs pendant la fermeture de Filmothèque");
		}
	}

	#checkUrlServerMiddleware(request, response, next) {
		return request.hostname !== this.#configuration.url_server ?
			response.status(403).send(`
				<html>
					<body>
						<h1>accès refusé</h1>
					</body>
				</html>
			`) :
			next();
	}

	// eslint-disable-next-line no-unused-vars
	#errorMiddleware(error, request, response, next) {
		this.#logger.log("error", error.stack);
		response.status(500).send(`
			<html>
				<body>
					<h1>Une erreur grave est survenue</h1>
					<hr>
					<p>Description de l'erreur : ${error.message}</p>
				</body>
			</html>
		`);
	}

	start() {
		if (this.#closing) {
			return Promise.reject(new Error("Server is closed"));
		}
		if (this.#startPromise) {
			return this.#startPromise;
		}
		if (this.#stopPromise) {
			console.log();
			return Promise.reject(new Error("Server is shutting down"));
		}

		console.log();
		console.log("Server starting ...");
		this.#startPromise = new Promise((resolve, reject) => {
			this.server = this.#configuration.ssl.enable ?
				https.createServer({
					/* eslint-disable-next-line no-sync */
					key: fs.readFileSync(this.#configuration.ssl.keyFile),
					/* eslint-disable-next-line no-sync */
					cert: fs.readFileSync(this.#configuration.ssl.certFile),
				}, this.#app) :
				http.createServer(this.#app);
			this.server.on("error", (error) => {
				const messageError = `impossible server start : ${error.message}`;
				console.log(messageError);
				this.#logger.log("error", messageError);
				reject(error);
			});
			this.server.on("listening", () => {
				console.log("Server started");
				this.#logger.log("info", `start server to ${
					this.#configuration.host
				}:${
					this.#configuration.port
				} ${this.#configuration.ssl.enable ? "in ssl mode" : ""}`,
				);

				this.#logger.log("info", `url to start application : ${
					this.#configuration.ssl.enable ? "https" : "http"
				}://${
					this.#configuration.url_server
				}:${
					this.#configuration.port
				}/`);

				if (!process.listeners("SIGINT").includes(this.#handleExitSignalBind)) {
					process.on("SIGINT", this.#handleExitSignalBind);
					process.on("SIGTERM", this.#handleExitSignalBind);
					process.on("SIGUSR1", this.#handleReloadSignalBind);
				}

				resolve();
			});
			this.server.listen({
				port: this.#configuration.port,
				host: this.#configuration.host,
			});
		}).finally(() => {
			this.#startPromise = null;
		});
		return this.#startPromise;
	}

	stop() {
		if (this.#stopPromise) {
			return this.#stopPromise;
		}
		if (this.#startPromise) {
			return this.#startPromise.then(() => this.stop(), () => this.stop());
		}
		console.log(); console.log("Server stopping ...");
		if (!this.server?.listening) {
			this.server = null;
			return Promise.resolve();
		}

		const timeoutCloseAllConnection = setTimeout(() => {
			this.#logger.log("info", "forcing close all connections");
			this.server?.closeAllConnections();
		}, this.#configuration.closeTimeoutInMin * 60 * 1000);

		this.#stopPromise = new Promise((resolve, reject) => {
			this.server.on("error", (error) => {
				const messageError = `Server not closed : ${error.message}`;
				console.log(messageError);
				this.#logger.log("error", messageError);
				reject(error);
			});
			this.server.on("close", () => {
				console.log("Server stopped");
				this.#logger.log("info", "Server is closed");
				this.server = null;
				resolve();
			});
			this.server.closeIdleConnections();
			this.server.close();
		}).finally(() => {
			clearTimeout(timeoutCloseAllConnection);
			this.#stopPromise = null;
		});
		return this.#stopPromise;
	}

	close() {
		if (!this.#closing) {
			this.#closing = (async() => {
				try {
					await this.stop();
				} finally {
					try {
						if (this.context) {
							await Server.#closeContext(this.context);
						}
					} finally {
						process.removeListener("SIGINT", this.#handleExitSignalBind);
						process.removeListener("SIGTERM", this.#handleExitSignalBind);
						process.removeListener("SIGUSR1", this.#handleReloadSignalBind);
					}
				}
			})();
		}
		return this.#closing;
	}

	async #handleExitSignal() {
		console.log(); console.log("Exit Signal receive");
		try {
			await this.close();
			process.exitCode = 0;
		} catch (error) {
			console.log(`impossible server stop : ${error.message}`);
			process.exitCode = 1;
			// eslint-disable-next-line no-process-exit
			setTimeout(() => process.exit(1), 1000);
		}
	}

	async #handleReloadSignal() {
		try {
			console.log(); console.log("Reload Signal receive");
			await this.stop();
			if (!this.#closing) {
				await this.start();
			}
		} catch (error) {
			console.log(`impossible server stop or start : ${error.message}`);
			await this.#handleExitSignal();
			process.exitCode = 1;
		}
	}
}
