/* eslint-disable no-sync */

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { Server } from "../server.js";

const admin = { name: "serge", password: "fixture-admin" };
const hash = (name) => createHash("sha256").update(name).digest("hex");
const envelope = (users) => ({ format: "filmotheque-users", version: 1, users });
const profile = (name, overrides) => ({
	name, password: "fixture-password", pseudo: name, active: true,
	description: "", sexe: "F", avatar_id: "woman-03", avatar_format: "svg", ...overrides,
});

async function fixture(testContext) {
	for (const key of [ "PORT", "HOST", "URL_SERVER", "SSL_ENABLE", "MOVIES_DIR", "DB_DIR", "LOGS_FILE", "LOGS_LEVEL" ]) {
		const value = process.env[key];
		if (value !== undefined) {
			delete process.env[key];
			testContext.after(() => {
				process.env[key] = value;
			});
		}
	}
	const directory = await fs.mkdtemp(path.join(tmpdir(), "filmotheque-transfer-"));
	const configuration = path.join(directory, "configuration.json");
	const log = path.join(directory, "server.log");
	let server;
	testContext.after(async() => {
		await server?.close();
		await fs.rm(directory, { recursive: true, force: true });
	});
	await fs.writeFile(configuration, JSON.stringify({
		server: { host: "localhost", port: 4173, url_server: "localhost", ssl: { enable: false } },
		storage: { databaseDirectory: directory, moviesDirectory: path.join(directory, "films") },
		logs: { file: log },
	}));
	server = await Server.createServerAndStart(configuration);
	await server.context.usersStore.update({ ...admin, pseudo: "Administrateur de fixture" });
	return { server, configuration, log, ...server.context };
}

function request(route, { credentials = admin, method = "GET", body, type, encoding } = {}) {
	const headers = {};
	if (credentials) {
		headers.Authorization = `Basic ${Buffer.from(`${credentials.name}:${credentials.password}`).toString("base64")}`;
	}
	if (type) {
		headers["Content-Type"] = type;
	}
	if (encoding) {
		headers["Content-Encoding"] = encoding;
	}
	return fetch(`http://localhost:4173/api/users${route}`, { method, headers, body });
}

const importFile = (file, credentials = admin, query = "") => request(`/admin/import${query}`, {
	method: "POST", type: "application/json", body: JSON.stringify(file), credentials,
});

const replaceMode = "?mode=replace";

const accounts = ({ users, usersByLogin }) => [
	Array.from(users.getRange()), Array.from(usersByLogin.getRange()),
];

test("comptes HTTP 4173 : refus métier, droits et succès sans erreur OpenAPI", async(testContext) => {
	const { database } = await fixture(testContext);
	const reader = { name: "lectrice", password: "fixture-password", pseudo: "Lectrice", active: true, description: "", sexe: "F" };
	const route = `/${reader.name}`;
	const json = (method, body) => ({ method, type: "application/json", body: JSON.stringify(body) });
	const detail = { ...reader, is_admin: false };
	const created = await request("", json("POST", reader));
	assert.equal(created.status, 201);
	assert.deepEqual(await created.json(), detail);
	const fetched = await request(route);
	assert.equal(fetched.status, 200);
	assert.deepEqual(await fetched.json(), {
		...detail, statistics: { downloads: 0, viewings: 0 },
	});
	const modified = await request(route, json("PATCH", { description: "Profil modifié" }));
	assert.equal(modified.status, 200);
	assert.deepEqual(await modified.json(), { ...detail, description: "Profil modifié" });

	const unauthorized = { status: 401, error_description: "Unauthorized" };
	const notFound = { status: 404, error_description: "Not Found" };
	const badRequest = { status: 400, error_description: "Bad Request" };
	const before = accounts(database);
	const duplicate = { ...reader, password: "replacement-password", pseudo: "Ne doit pas remplacer", active: false };
	for (const [ target, options, expected ] of [
		[ "", json("POST", duplicate), { ...badRequest, errors: [ { errorCode: "alreadyExists", message: "user already exists" } ] } ],
		[ `/${admin.name}`, { method: "DELETE" }, unauthorized ],
		[ "", { credentials: reader }, unauthorized ],
		[ "", { ...json("POST", { ...reader, name: "nouveau" }), credentials: reader }, unauthorized ],
		[ route, { credentials: reader }, unauthorized ],
		[ route, { ...json("PATCH", { pseudo: "Interdit" }), credentials: reader }, unauthorized ],
		[ route, { method: "DELETE", credentials: reader }, unauthorized ],
		[ "/inconnu/avatar", { credentials: reader }, notFound ],
		...[ [ "POST", "" ], [ "PATCH", route ] ].flatMap(([ method, writeRoute ]) => [
			[ writeRoute, { method, type: "application/json", body: "{" }, {
				...badRequest, errors: [ { codeError: "badJson", messageError: "body is not json" } ],
			} ],
			[ writeRoute, json(method, { description: "a".repeat(100 * 1024) }), { status: 413, error_description: "Payload Too Large" } ],
			[ writeRoute, { method, type: "text/plain", body: "texte" }, { status: 415, error_description: "Unsupported Media Type" } ],
		]),
	]) {
		const response = await request(target, options);
		assert.equal(response.status, expected.status, `${options.method || "GET"} ${target || "/"}`);
		assert.match(response.headers.get("content-type"), /^application\/json\b/);
		assert.equal(response.headers.get("www-authenticate"), null);
		assert.deepEqual(await response.json(), expected);
		assert.deepEqual(accounts(database), before);
	}
	for (const [ credentials, status, challenge ] of [
		[ admin, 204, null ], [ reader, 401, null ], [ null, 401, "Basic" ],
	]) {
		const response = await request(route, { method: "HEAD", credentials });
		assert.equal(response.status, status);
		assert.equal(response.headers.get("www-authenticate"), challenge);
		assert.equal(await response.text(), "");
	}
	const unauthenticated = await request(route, { credentials: null });
	assert.equal(unauthenticated.status, 401);
	assert.equal(unauthenticated.headers.get("www-authenticate"), "Basic");
	assert.equal(await unauthenticated.text(), "");
	assert.equal((await request("/me", { credentials: reader })).status, 200);
	const avatar = await request(`${route}/avatar`, { credentials: reader });
	assert.equal(avatar.status, 200);
	assert.match(avatar.headers.get("content-type"), /^image\/svg\+xml\b/);
	await avatar.arrayBuffer();
	assert.deepEqual(accounts(database), before);

	const uuid = database.usersByLogin.get(hash(reader.name));
	const deleted = await request(route, { method: "DELETE" });
	assert.equal(deleted.status, 204);
	assert.equal(await deleted.text(), "");
	assert.deepEqual(accounts(database), [
		before[0].filter(({ key }) => key !== uuid),
		before[1].filter(({ key }) => key !== hash(reader.name)),
	]);
	const after = accounts(database);
	const head = await request(route, { method: "HEAD" });
	assert.equal(head.status, 404);
	assert.equal(await head.text(), "");
	for (const options of [ {}, json("PATCH", { pseudo: "Absent" }), { method: "DELETE" } ]) {
		const response = await request(route, options);
		assert.equal(response.status, 404, `${options.method || "GET"} ${route}`);
		assert.match(response.headers.get("content-type"), /^application\/json\b/);
		assert.deepEqual(await response.json(), notFound);
		assert.deepEqual(accounts(database), after);
	}
});

test("comptes HTTP 4173 : refuser un PATCH JSON sans corps ni cadrage", async(testContext) => {
	const { database, usersStore } = await fixture(testContext);
	const user = profile("inactif", { active: false });
	await usersStore.insert(user);
	const before = accounts(database);
	const response = await new Promise((resolve, reject) => {
		const pending = httpRequest(`http://localhost:4173/api/users/${user.name}`, {
			method: "PATCH",
			headers: {
				Authorization: `Basic ${Buffer.from(`${admin.name}:${admin.password}`).toString("base64")}`,
				"Content-Type": "application/json",
			},
		}, resolve);
		// Les clients HTTP peuvent ajouter Content-Length: 0 à une requête sans corps.
		pending.removeHeader("Content-Length");
		pending.removeHeader("Transfer-Encoding");
		pending.on("error", reject);
		pending.end();
	});
	let body = "";
	for await (const chunk of response.setEncoding("utf8")) {
		body += chunk;
	}
	assert.equal(response.statusCode, 400);
	assert.deepEqual(JSON.parse(body), {
		status: 400, error_description: "Bad Request",
		errors: [ {
			path: "/body", message: "must have required property 'body'", errorCode: "required.openapi.validation",
		} ],
	});
	assert.deepEqual(accounts(database), before);
	const explicit = await request(`/${user.name}`, { method: "PATCH", type: "application/json", body: "{}" });
	assert.equal(explicit.status, 200);
	assert.equal((await explicit.json()).active, true);
});

test("comptes : valider l’avatar à la création et à la modification via HTTP 4173 et le store", async(testContext) => {
	const { database, usersStore } = await fixture(testContext);
	const existing = profile("existant", { avatar_id: undefined, avatar_format: undefined });
	const created = await request("", { method: "POST", type: "application/json", body: JSON.stringify(existing) });
	assert.equal(created.status, 201);
	const uuid = database.usersByLogin.get(hash(existing.name));
	assert.match(database.users.get(uuid).avatar_id, /^woman-\d{2}$/);
	assert.equal(database.users.get(uuid).avatar_format, "svg");

	const before = accounts(database);
	const candidate = profile("nouveau", { password: "sentinelle-avatar" });
	for (const [ field, value ] of [ [ "avatar_id", "portrait perso" ], [ "avatar_id", "" ], [ "avatar_format", ".svg" ] ]) {
		for (const [ method, route, fields ] of [
			[ "POST", "", candidate ],
			[ "PATCH", `/${existing.name}`, { password: candidate.password } ],
		]) {
			const body = JSON.stringify({ ...fields, [field]: value });
			const response = await request(route, { method, type: "application/json", body });
			assert.equal(response.status, 400, `${method} ${field}=${JSON.stringify(value)}`);
			const text = await response.text();
			const error = JSON.parse(text);
			assert.equal(error.status, 400);
			assert.ok(error.errors.some(({ path: fieldPath }) => fieldPath === `/body/${field}`));
			assert.ok(!text.includes(candidate.password));
			assert.deepEqual(accounts(database), before);
		}
		const invalid = { message: "invalidDocument" };
		await assert.rejects(usersStore.insert({ ...candidate, [field]: value }), invalid);
		assert.deepEqual(accounts(database), before);
		await assert.rejects(usersStore.update({ name: existing.name, pseudo: "Modifié", [field]: value }), invalid);
		assert.deepEqual(accounts(database), before);
	}

	const avatar = { avatar_id: "Avatar_Test-42", avatar_format: "PNG2" };
	const updated = await request(`/${existing.name}`, {
		method: "PATCH", type: "application/json", body: JSON.stringify(avatar),
	});
	assert.equal(updated.status, 200);
	assert.equal(database.users.get(uuid).avatar_id, avatar.avatar_id);
	assert.equal(database.users.get(uuid).avatar_format, avatar.avatar_format);
});

test("transfert HTTP 4173 : instantané, connexion, droits et import sans écrasement", async(testContext) => {
	const source = await fixture(testContext);
	const active = profile("élise", { password: "source-active-password", description: "Été + mer" });
	const shared = profile("elise", { password: "source-shared-password" });
	const inactive = profile("Élise", { active: false });
	await source.usersStore.update({ name: admin.name, password: "source-admin-password" });
	const sourceAdmin = { ...admin, password: "source-admin-password" };
	for (const document of [ active, inactive, shared ]) {
		await source.usersStore.insert(document);
	}
	const exported = await request("/admin/export", { credentials: sourceAdmin });
	assert.equal(exported.status, 200);
	assert.match(exported.headers.get("content-type"), /^application\/json\b/);
	assert.match(exported.headers.get("content-disposition"),
		/^attachment; filename="filmotheque-utilisateurs-\d{4}-\d{2}-\d{2}\.json"$/);
	assert.equal(exported.headers.get("cache-control"), "no-store");
	const file = await exported.json();
	assert.deepEqual(file, envelope(file.users));
	assert.equal(file.users.length, 4);
	for (const expected of [ active, inactive, shared ]) {
		assert.deepEqual(file.users.find(({ name }) => name === expected.name), expected);
	}
	assert.equal(file.users.find(({ name }) => name === admin.name).password, sourceAdmin.password);
	const originalUuid = source.database.usersByLogin.get(hash(active.name));
	await source.server.close();

	const destination = await fixture(testContext);
	const { database, usersStore } = destination;
	const reader = profile(shared.name, { password: "destination-password", pseudo: "Profil à conserver" });
	await usersStore.insert(reader);
	for (const name of [ "admin", "export", "import" ]) {
		await usersStore.insert(profile(name, { description: "Compte témoin" }));
	}
	const existing = accounts(database);
	const movie = { _id: "42", themoviedb_id: "42", title: "Film témoin" };
	database.root.transactionSync(() => database.movies.putSync("42", movie));
	for (const [ unauthorized, denied ] of [
		[ await request("/admin/export", { credentials: null }), await request("/admin/export", { credentials: reader }) ],
		[ await importFile(file, null), await importFile(file, reader) ],
	]) {
		assert.equal(unauthorized.status, 401);
		assert.equal(unauthorized.headers.get("www-authenticate"), "Basic");
		assert.equal(await unauthorized.text(), "");
		assert.equal(denied.status, 401);
		assert.deepEqual(await denied.json(), { status: 401, error_description: "Unauthorized" });
	}
	assert.deepEqual(accounts(database), existing);
	for (const name of [ "admin", "export", "import" ]) {
		const response = await request(`/${name}`);
		assert.equal(response.status, 200);
		assert.equal((await response.json()).name, name);
	}
	const imported = await importFile(file);
	assert.equal(imported.status, 200);
	assert.equal(imported.headers.get("cache-control"), "no-store");
	assert.deepEqual(await imported.json(), { number_imported: 2, number_skipped: 2 });
	const listed = await request("/?page=1&page_size=20");
	assert.equal(listed.status, 200);
	assert.equal((await listed.json()).users.find(({ name }) => name === inactive.name)?.description, "");
	assert.equal((await request("/me", { credentials: active })).status, 200);
	assert.equal((await request("/me", { credentials: inactive })).status, 401);
	assert.equal((await request("/me", { credentials: reader })).status, 200);
	assert.equal((await request("/me", { credentials: shared })).status, 401);
	assert.equal((await request("/me")).status, 200);
	const importedUuid = database.usersByLogin.get(hash(active.name));
	assert.ok(importedUuid);
	assert.notEqual(importedUuid, originalUuid);
	assert.deepEqual(database.users.get(importedUuid), active);
	for (const { key, value } of existing[0]) {
		assert.deepEqual(database.users.get(key), value);
	}
	for (const { key, value } of existing[1]) {
		assert.equal(database.usersByLogin.get(key), value);
	}
	assert.deepEqual(database.movies.get("42"), movie);
	const replay = await importFile(file);
	assert.equal(replay.status, 200);
	assert.deepEqual(await replay.json(), { number_imported: 0, number_skipped: 4 });
	const parallel = envelope([ profile("concurrent") ]);
	const results = await Promise.all([ importFile(parallel), importFile(parallel) ]);
	assert.ok(results.every((response) => response.status === 200));
	const counts = await Promise.all(results.map((response) => response.json()));
	assert.deepEqual(counts.map((result) => result.number_imported).sort(), [ 0, 1 ]);
});

test("remplacement HTTP 4173 : seuls les comptes ordinaires et leurs index changent", async(testContext) => {
	const { database, usersStore } = await fixture(testContext);
	const reader = profile("commun", { password: "destination-reader-password" });
	for (const document of [ reader, profile("absent"), profile("inactif", { active: false }) ]) {
		await usersStore.insert(document);
	}
	const before = accounts(database);
	const adminUuid = database.usersByLogin.get(hash(admin.name));
	const adminDocument = database.users.get(adminUuid);
	const readerUuid = database.usersByLogin.get(hash(reader.name));
	const movie = { _id: "42", themoviedb_id: "42", title: "Film témoin" };
	database.root.transactionSync(() => database.movies.putSync("42", movie));

	const sourceAdmin = profile(admin.name, { password: "source-admin-password" });
	const shared = profile(reader.name, { password: "source-reader-password", pseudo: "Profil de la source" });
	const added = profile("Serge"); // Le login administrateur se compare sans normalisation.
	const file = envelope([ sourceAdmin, shared, added ]);
	for (const credentials of [ null, reader ]) {
		assert.equal((await importFile(file, credentials, replaceMode)).status, 401);
	}
	for (const query of [ "?mode=typo", "?mode=replace&mode=add" ]) {
		const response = await importFile(file, admin, query);
		assert.equal(response.status, 400);
		assert.deepEqual(await response.json(), { status: 400, error_description: "Bad Request", code: "invalid_import" });
	}
	assert.deepEqual(accounts(database), before);

	const response = await importFile(file, admin, replaceMode);
	assert.equal(response.status, 200);
	assert.equal(response.headers.get("cache-control"), "no-store");
	assert.deepEqual(await response.json(), { number_removed: 3, number_imported: 2 });
	assert.equal(database.usersByLogin.get(hash(admin.name)), adminUuid);
	assert.deepEqual(database.users.get(adminUuid), adminDocument);
	assert.equal((await request("/me")).status, 200);
	assert.equal((await request("/me", { credentials: sourceAdmin })).status, 401);
	assert.equal((await request("/me", { credentials: reader })).status, 401);
	assert.equal((await request("/me", { credentials: shared })).status, 200);
	assert.equal((await request("/me", { credentials: added })).status, 200);
	assert.notEqual(database.usersByLogin.get(hash(shared.name)), readerUuid);
	assert.deepEqual(database.users.get(database.usersByLogin.get(hash(shared.name))), shared);
	assert.deepEqual(database.users.get(database.usersByLogin.get(hash(added.name))), added);
	assert.equal(database.users.get(readerUuid), undefined);
	assert.equal(database.usersByLogin.get(hash("absent")), undefined);
	assert.equal(database.usersByLogin.get(hash("inactif")), undefined);
	assert.equal(database.users.getCount(), 3);
	assert.equal(database.usersByLogin.getCount(), 3);
	assert.deepEqual(Array.from(database.movies.getRange()), [ { key: "42", value: movie } ]);
});

test("import HTTP 4173 : validations et erreurs sans divulgation", async(testContext) => {
	const { database, log, logger, usersStore } = await fixture(testContext);
	await usersStore.insert(profile("existant"));
	const before = accounts(database);
	const logged = testContext.mock.method(logger, "log");
	const secret = "sentinelle-mot-de-passe";
	const privateField = "sentinelle-champ-prive";
	const first = profile("sentinelle-login", { password: secret });
	const later = profile(admin.name, { password: secret });
	const cases = [
		[ { version: 2 }, "invalid_import" ],
		[ { version: "1" }, "invalid_import" ],
		[ { users: [ first, { ...later, active: undefined } ] }, "invalid_import" ],
		[ { users: [ first, { ...later, active: "false" } ] }, "invalid_import" ],
		[ { users: [ first, { ...later, description: undefined } ] }, "invalid_import" ],
		[ { users: [ { ...first, [privateField]: secret } ] }, "invalid_import" ],
		[ { users: [ first, { ...later, avatar_id: "../ailleurs" } ] }, "invalid_user", 2 ],
		[ { users: [ first, { ...later, avatar_format: "../svg" } ] }, "invalid_user", 2 ],
		[ { users: [ first, { ...first, pseudo: "différent" } ] }, "duplicate_login", 2 ],
		[ `{"password":"${secret}"`, "invalid_json" ],
	];
	const json = JSON.stringify(envelope([ first ]));
	const max = 100 * 1024;
	for (const query of [ "", replaceMode ]) {
		for (const [ payload, code, entry ] of cases) {
			const body = typeof payload === "string" ? payload : JSON.stringify({ ...envelope([ first ]), ...payload });
			const response = await request(`/admin/import${query}`, { method: "POST", type: "application/json", body });
			assert.equal(response.status, 400);
			assert.equal(response.headers.get("cache-control"), "no-store");
			assert.deepEqual(await response.json(), {
				status: 400, error_description: "Bad Request", code, ...entry && { entry },
			});
			assert.deepEqual(accounts(database), before);
		}
	}
	// Le parseur JSON intervient avant OpenAPI et le routeur utilisateurs.
	for (const [ method, expected ] of [
		[ "POST", { status: 400, error_description: "Bad Request", code: "invalid_json" } ],
		[ "PATCH", { status: 400, error_description: "Bad Request", errors: [ {
			codeError: "badJson", messageError: "body is not json",
		} ] } ],
	]) {
		const response = await request(`/ADMIN/IMPORT/${replaceMode}`, { method, type: "application/json", body: "{" });
		assert.equal(response.status, 400);
		assert.deepEqual(await response.json(), expected);
	}
	for (const options of [ { type: "text/plain" }, { type: "application/json; charset=iso-8859-1" },
		{ type: "application/json", encoding: "unsupported" } ]) {
		const response = await request(`/admin/import${replaceMode}`, { method: "POST", body: json, ...options });
		assert.equal(response.status, 415);
		assert.deepEqual(await response.json(), {
			status: 415, error_description: "Unsupported Media Type", code: "unsupported_media_type",
		});
		assert.deepEqual(accounts(database), before);
	}
	for (const documents of [ [], [ later ] ]) {
		const response = await importFile(envelope(documents), admin, replaceMode);
		assert.equal(response.status, 400);
		assert.deepEqual(await response.json(), {
			status: 400, error_description: "Bad Request", code: "no_ordinary_users",
		});
		assert.deepEqual(accounts(database), before);
	}

	const logCount = logged.mock.callCount();
	const oversizedBody = { method: "POST", type: "application/json", body: json.padEnd(max + 1) };
	const oversizedImport = await request("/admin/import", oversizedBody);
	assert.equal(oversizedImport.status, 413);
	assert.deepEqual(await oversizedImport.json(), { status: 413, error_description: "Payload Too Large", code: "import_too_large" });
	assert.equal(oversizedImport.headers.get("cache-control"), "no-store");
	const oversizedCreate = await request("", oversizedBody);
	assert.equal(oversizedCreate.status, 413);
	assert.deepEqual(await oversizedCreate.json(), { status: 413, error_description: "Payload Too Large" });
	assert.equal(logged.mock.callCount(), logCount);
	assert.deepEqual(accounts(database), before);
	// Injecter un document invalide sans passer par la validation du store.
	const corrupted = profile("existant", { password: secret, description: undefined });
	const uuid = database.usersByLogin.get(hash(corrupted.name));
	database.root.transactionSync(() => database.users.putSync(uuid, corrupted));
	const refusedExport = await request("/admin/export");
	assert.equal(refusedExport.status, 500);
	assert.equal(refusedExport.headers.get("cache-control"), "no-store");
	assert.equal(refusedExport.headers.get("content-disposition"), null);
	assert.deepEqual(await refusedExport.json(), { status: 500, error_description: "Internal Server Error", code: "export_failed" });
	const logText = await fs.readFile(log, "utf8");
	for (const sentinel of [ secret, first.name, privateField ]) {
		assert.ok(!logText.includes(sentinel));
	}
	const allowed = await request("/admin/import", {
		method: "POST", type: "application/json; charset=utf-8", body: json.padEnd(max),
	});
	assert.equal(allowed.status, 200);
	assert.deepEqual(await allowed.json(), { number_imported: 1, number_skipped: 0 });
});

test("export HTTP 4173 : l’administrateur seul et les exports de plus de 100 Kio restent téléchargeables", async(testContext) => {
	const { usersStore } = await fixture(testContext);
	const adminOnly = await request("/admin/export");
	assert.equal(adminOnly.status, 200);
	const file = await adminOnly.json();
	assert.deepEqual(file.users.map(({ name }) => name), [ admin.name ]);
	const added = await importFile(file);
	assert.equal(added.status, 200);
	assert.deepEqual(await added.json(), { number_imported: 0, number_skipped: 1 });

	const large = profile("profil-long", { description: "é".repeat(60 * 1024) });
	await usersStore.insert(large);
	const exported = await request("/admin/export");
	assert.equal(exported.status, 200);
	assert.match(exported.headers.get("content-disposition"), /^attachment;/);
	const text = await exported.text();
	assert.ok(Buffer.byteLength(text) > 100 * 1024);
	assert.deepEqual(JSON.parse(text).users.find(({ name }) => name === large.name), large);
});

test("import HTTP 4173 : rollback du fichier et durabilité non confirmée", async(testContext) => {
	const { server, database, usersStore, configuration } = await fixture(testContext);
	await usersStore.insert(profile("existant"));
	const before = accounts(database);
	const existingUuid = database.usersByLogin.get(hash("existant"));
	const file = envelope([ profile("nouveau"), profile("autre") ]);
	for (const query of [ "", replaceMode ]) {
		const put = database.usersByLogin.putSync.bind(database.usersByLogin);
		let writes = 0, removedBeforeFailure;
		const failure = testContext.mock.method(database.usersByLogin, "putSync", (...args) => {
			put(...args);
			if (++writes === 2) {
				removedBeforeFailure = database.users.get(existingUuid) === undefined &&
					database.usersByLogin.get(hash("existant")) === undefined;
				throw new Error("échec d’écriture injecté");
			}
		});
		const failed = await importFile(file, admin, query);
		failure.mock.restore();
		assert.equal(failed.status, 500);
		assert.deepEqual(await failed.json(), { status: 500, error_description: "Internal Server Error", code: "import_not_committed" });
		assert.equal(writes, 2);
		assert.equal(removedBeforeFailure, query === replaceMode);
		assert.deepEqual(accounts(database), before);
	}

	// Deux logins distincts en JSON peuvent produire la même séquence UTF-8 pour le hash.
	const collision = await importFile(envelope([ profile("nom-\ud800"), profile("nom-\ud801") ]));
	assert.equal(collision.status, 500);
	assert.equal((await collision.json()).code, "import_not_committed");
	assert.deepEqual(accounts(database), before);

	// Le même nombre d’entrées ne garantit pas la correspondance compte/index.
	database.root.transactionSync(() => {
		database.usersByLogin.removeSync(hash("existant"));
		database.usersByLogin.putSync(hash("incorrect"), existingUuid);
	});
	const corrupt = accounts(database);
	const rejected = await importFile(envelope([ ...file.users, profile("existant") ]));
	assert.equal(rejected.status, 500);
	assert.equal((await rejected.json()).code, "import_not_committed");
	assert.deepEqual(accounts(database), corrupt);
	await usersStore.rebuildLoginIndex();
	assert.deepEqual(accounts(database), before);

	let startedFlush, finishFlush;
	const started = new Promise((resolve) => {
		startedFlush = resolve;
	});
	const gate = new Promise((resolve) => {
		finishFlush = resolve;
	});
	const syncFailure = testContext.mock.method(database, "flush", async() => {
		startedFlush();
		await gate;
		throw new Error("échec de synchronisation injecté");
	});
	let replied = false;
	const pending = importFile(file, admin, replaceMode).then((response) => {
		replied = true;
		return response;
	});
	try {
		await Promise.race([ started, pending ]);
		assert.equal(replied, false);
		assert.equal((await request("/me", { credentials: file.users[0] })).status, 200);
		assert.equal((await request("/me", { credentials: profile("existant") })).status, 401);
		assert.equal(replied, false);
	} finally {
		finishFlush();
		syncFailure.mock.restore();
	}
	const unconfirmed = await pending;
	assert.equal(unconfirmed.status, 500);
	assert.deepEqual(await unconfirmed.json(), { status: 500, error_description: "Internal Server Error", code: "durability_unconfirmed" });
	await server.close();
	const restarted = await Server.createServerAndStart(configuration);
	try {
		assert.equal((await request("/me", { credentials: profile("existant") })).status, 401);
		for (const document of file.users) {
			assert.equal((await request("/me", { credentials: document })).status, 200);
		}
	} finally {
		await restarted.close();
	}
});

test("import HTTP 4173 : bilan rejeté après commit, résultat incertain", async(testContext) => {
	const { usersStore, database } = await fixture(testContext);
	const document = profile("commis");
	const original = usersStore.importUsers.bind(usersStore);
	testContext.mock.method(usersStore, "importUsers", async(...args) => {
		await original(...args);
		return { number_imported: "diagnostic-confidentiel" };
	});
	const response = await importFile(envelope([ document ]));
	assert.equal(response.status, 500);
	assert.deepEqual(await response.json(), { status: 500, error_description: "Internal Server Error", code: "import_outcome_unknown" });
	assert.deepEqual(database.users.get(database.usersByLogin.get(hash(document.name))), document);
});
