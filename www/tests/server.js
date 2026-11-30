import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Server } from "../../server/server.js";
import { Database } from "../../server/services/database.js";
import { UsersStore } from "../../server/stores/users.store.js";

export async function startFixture(directory, { selectUsers = users => users, movieCount = 24 } = {}) {
	for (const key of ["PORT", "HOST", "URL_SERVER", "SSL_ENABLE", "MOVIES_DIR", "DB_DIR", "LOGS_FILE", "LOGS_LEVEL"]) {
		delete process.env[key];
	}
	const configLoader = { getValue: () => directory };
	const database = await Database.open({ configLoader });
	try {
		const users = new UsersStore({ database });
		for (const user of selectUsers([
			{ name: "serge", password: "test-admin", pseudo: "Administrateur", description: "Compte de test", sexe: "M" },
			{ name: "alice", password: "test-alice", pseudo: "Alice", description: "Lectrice de test", sexe: "F" },
			{ name: "bruno", password: "test-bruno", pseudo: "Bruno", description: "Lecteur de test", sexe: "M" },
		])) {
			await users.insert(user);
		}
		for (let index = 1; index <= movieCount; index++) {
			const title = `Film de test ${String(index).padStart(2, "0")}`;
			const tmdb = String(72544 + index);
			fs.writeFileSync(path.join(directory, `${title}.avi`), "Contenu de test");
			database.root.transactionSync(() => database.movies.putSync(tmdb, {
				_id: tmdb, title, file_name: `${title}.avi`,
				date_added: index <= 17 ? "2026-03-17" : "2025-12-06", size: index * 1048576,
				themoviedb_id: tmdb, allocine_id: "144687", imdb_id: "tt1397514",
			}));
		}
	} finally {
		await database.close();
	}
	const configuration = path.join(directory, "configuration.json");
	fs.writeFileSync(configuration, JSON.stringify({
		storage: { databaseDirectory: directory, moviesDirectory: directory },
		server: { port: 4173, host: "localhost", url_server: "localhost" },
		logs: { file: path.join(directory, "server.log"), level: "error" },
		vuejs: { pageSize: 3 },
	}));
	return Server.createServerAndStart(configuration);
}

if (import.meta.main) {
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), "filmotheque-test-"));
	process.once("exit", () => fs.rmSync(directory, { recursive: true, force: true }));
	startFixture(directory, { movieCount: process.argv.includes("--empty") ? 0 : 24 })
		.catch((error) => { console.error(error); process.exitCode = 1; });
}
