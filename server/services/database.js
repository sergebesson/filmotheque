/* eslint-disable no-sync */

import fs from "node:fs/promises";
import path from "node:path";
import { open } from "lmdb";

export class Database {
	#pending = new Set();
	#closing = null;

	static async open({ configLoader }) {
		const directory = configLoader.getValue("storage.databaseDirectory");
		const destination = path.join(directory, "filmotheque-lmdb");
		await fs.mkdir(destination, { recursive: true, mode: 0o770 });
		const root = open({ path: destination, noSubdir: false, overlappingSync: false });
		try {
			const database = new Database(root);
			root.transactionSync(() => {
				database.users = root.openDB({ name: "users", encoding: "json" });
				database.usersByLogin = root.openDB({ name: "usersByLogin", encoding: "string" });
				database.movies = root.openDB({ name: "movies", encoding: "json" });
				database.movieTotals = root.openDB({ name: "movieTotals", encoding: "json" });
				database.userTotals = root.openDB({ name: "userTotals", encoding: "json" });
			});
			return database;
		} catch (error) {
			await root.close();
			throw error;
		}
	}

	constructor(root) {
		this.root = root;
	}

	run(operation) {
		if (this.#closing) {
			return Promise.reject(new Error("Database is closing"));
		}
		const operationPromise = Promise.resolve().then(operation);
		this.#pending.add(operationPromise);
		return operationPromise.finally(() => this.#pending.delete(operationPromise));
	}

	async flush() {
		try {
			await this.root.flushed;
		} catch (cause) {
			throw new Error("Durabilité non confirmée après commit LMDB", { cause });
		}
	}

	close() {
		if (!this.#closing) {
			this.#closing = (async() => {
				await Promise.allSettled(this.#pending);
				try {
					await this.flush();
				} finally {
					await this.root.close();
				}
			})();
		}
		return this.#closing;
	}
}
