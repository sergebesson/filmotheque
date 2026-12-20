import { fork } from "node:child_process";
import { on } from "node:events";
import process from "node:process";

export const active = {
	name: "alice-active", pseudo: "Alice active", password: "fixture-active", description: "", sexe: "F",
};
export const inactive = { ...active, name: "alice-inactive", pseudo: "Alice inactive", password: "fixture-inactive", active: false };

export async function startTransferFixture(directory, options) {
	// Charger le serveur dans Node sans les hooks de modules du processus Playwright.
	const child = fork(new URL(import.meta.url), [], { execArgv: [], serialization: "advanced" });
	const replies = on(child, "message", { close: ["disconnect", "exit"] });
	const closed = new Promise(resolve => child.once("close", (code, signal) => resolve({ code, signal })));

	async function send(command, value) {
		const [, { done, value: reply }] = await Promise.all([
			new Promise((resolve, reject) => child.send({ command, value }, error => error ? reject(error) : resolve())),
			replies.next(),
		]);
		if (done) { throw new Error(`La fixture s’est arrêtée pendant ${command}.`); }
		if (reply[0].error) { throw reply[0].error; }
	}

	async function close() {
		const timer = setTimeout(() => child.kill("SIGKILL"), 5000);
		try {
			const [, { code, signal }] = await Promise.all([child.connected && send("close"), closed]);
			if (code !== 0) { throw new Error(`Arrêt de la fixture en échec (${signal ?? code}).`); }
		} finally {
			await closed;
			clearTimeout(timer);
		}
	}

	try {
		await send("start", { directory, options });
	} catch (error) {
		try {
			await close();
		} catch (closeError) {
			throw new AggregateError([error, closeError], "Impossible de démarrer et de fermer la fixture.");
		}
		throw error;
	}
	return {
		close,
		setInvalidExport: sentinel => send("setInvalidExport", sentinel),
		setIndexWriteFailure: enabled => send("setIndexWriteFailure", enabled),
		setFlushFailure: enabled => send("setFlushFailure", enabled),
	};
}

if (import.meta.main) {
	const { startFixture } = await import("./server.js");
	let server;
	let restoreExport;
	let restoreIndexWrite;
	let restoreFlush;
	const commands = {
		async start({ directory, options: { movieCount, transferSource, mobile } }) {
			server = await startFixture(directory, {
				movieCount, mobile,
				selectUsers: transferSource ? users => users.filter(user => user.name !== "bruno").map(user => user.name === "alice" ?
					{ ...user, pseudo: "Alice source", password: "fixture-alice-source" } : { ...user, description: "Admin source" })
					.concat(active, inactive) : undefined,
			});
			const { usersStore, database } = server.context;
			restoreExport = usersStore.exportUsers;
			restoreIndexWrite = database.usersByLogin.putSync;
			restoreFlush = database.flush;
		},
		setInvalidExport(sentinel) {
			server.context.usersStore.exportUsers = sentinel === undefined ? restoreExport : () => [{ password: sentinel }];
		},
		setIndexWriteFailure(enabled) {
			server.context.database.usersByLogin.putSync = enabled ? function (...args) {
				restoreIndexWrite.apply(this, args);
				throw new Error("Échec d’écriture injecté");
			} : restoreIndexWrite;
		},
		setFlushFailure(enabled) {
			server.context.database.flush = enabled ? async () => {
				throw new Error("Échec de synchronisation injecté");
			} : restoreFlush;
		},
		async close() { await server?.close(); },
	};

	let pending;
	process.on("message", ({ command, value }) => {
		pending = (async () => {
			let reply = {};
			try {
				await commands[command](value);
			} catch (error) {
				reply = { error };
			}
			if (process.connected) {
				process.send(reply, () => {
					if (command === "close" && process.connected) { process.disconnect(); }
				});
			}
		})();
	});
	// En cas d’arrêt du processus Playwright, libérer aussi le port et LMDB.
	process.once("disconnect", async () => {
		try {
			await pending;
			await server?.close();
		} catch (error) {
			console.error(error);
			process.exitCode = 1;
		}
	});
}
