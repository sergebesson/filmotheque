import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Server } from "../../server/server.js";
import { Database } from "../../server/services/database.js";
import { UsersStore } from "../../server/stores/users.store.js";

// Médias synthétiques : WebM/VP8 lisible, AVI/Xvid/MP3 et MKV/HEVC/DTS.
const movieFixtures = { 22: "seekable.webm", 23: "xvid-mp3.avi", 24: "hevc-dts.mkv" };

export async function startFixture(directory, { selectUsers = users => users, movieCount = 24, mobile = false, logLevel = "error", tmdbApiKey = "à définir" } = {}) {
	for (const key of ["PORT", "HOST", "URL_SERVER", "SSL_ENABLE", "MOVIES_DIR", "DB_DIR", "LOGS_FILE", "LOGS_LEVEL", "TMDB_API_KEY"]) {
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
			const fixture = movieFixtures[index];
			const fileName = fixture ? `${title}${path.extname(fixture)}` : `${title}.avi`;
			const file = path.join(directory, fileName);
			if (fixture) {
				fs.copyFileSync(new URL(`./fixtures/${fixture}`, import.meta.url), file);
			} else {
				fs.writeFileSync(file, "Contenu de test");
			}
			database.root.transactionSync(() => database.movies.putSync(tmdb, {
				_id: tmdb, title, file_name: fileName,
				date_added: index <= 17 ? "2026-03-17" : "2025-12-06", size: fixture ? fs.statSync(file).size : index * 1048576,
				themoviedb_id: tmdb, allocine_id: "144687", imdb_id: "tt1397514",
			}));
		}
	} finally {
		await database.close();
	}
	const host = mobile ? "127.0.0.2" : "localhost";
	const configuration = path.join(directory, "configuration.json");
	fs.writeFileSync(configuration, JSON.stringify({
		storage: { databaseDirectory: directory, moviesDirectory: directory },
		server: { port: 4173, host, url_server: host },
		logs: { file: path.join(directory, "server.log"), level: logLevel },
		vuejs: { pageSize: 3 },
		tmdb: { apiKey: tmdbApiKey },
	}));
	return Server.createServerAndStart(configuration);
}

if (import.meta.main) {
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), "filmotheque-test-"));
	process.once("exit", () => fs.rmSync(directory, { recursive: true, force: true }));
	startFixture(directory, { movieCount: process.argv.includes("--empty") ? 0 : 24, mobile: process.argv.includes("--mobile") })
		.catch((error) => { console.error(error); process.exitCode = 1; });
}
