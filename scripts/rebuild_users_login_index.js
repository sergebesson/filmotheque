/* eslint-disable no-console */

import yargs from "yargs";
import { LoadConfiguration } from "../server/services/load-configuration.js";
import { Database } from "../server/services/database.js";
import { UsersStore } from "../server/stores/users.store.js";

export async function rebuildUsersLoginIndex({ config }) {
	const configLoader = await new LoadConfiguration(config).load();
	const database = await Database.open({ configLoader });
	try {
		return await new UsersStore({ database }).rebuildLoginIndex();
	} finally {
		await database.close();
	}
}

if (import.meta.main) {
	const params = yargs(process.argv.slice(2))
		.locale("fr")
		.usage("usage : $0 --config <fichier>")
		.epilog("Exécuter application arrêtée. Reconstruit uniquement l’index, sans modifier les comptes ni les JSON.")
		.option("config", {
			describe: "fichier de configuration de la destination LMDB",
			alias: "c",
			type: "string",
			requiresArg: true,
			demandOption: true,
		})
		.strict()
		.wrap(100)
		.help()
		.argv;
	rebuildUsersLoginIndex(params)
		.then(({ number_indexed_users: count }) => {
			console.log(`Index des logins reconstruit : ${count} comptes ; comptes et JSON inchangés.`);
		})
		.catch((error) => {
			console.error(error.message);
			process.exitCode = 1;
		});
}
