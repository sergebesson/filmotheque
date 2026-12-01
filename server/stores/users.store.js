/* eslint-disable no-sync */

import { createHash, randomUUID } from "node:crypto";
import _ from "lodash";
import basicAuth from "express-basic-auth";
import Ajv from "ajv";
import ajvFormats from "ajv-formats";
import { searchDocuments } from "../services/search.js";
import { User } from "./user.js";

// Le paquet CommonJS ajoute safeCompare à la fonction exportée via module.exports.
// Node ne détecte pas cette propriété comme export nommé.
const { safeCompare } = basicAuth;

/**
 * @typedef {object} StoredUser
 * @property {string} name
 * @property {string} password
 * @property {string} pseudo
 * @property {boolean} [active] Peut être absent des anciens documents.
 * @property {string} description
 * @property {"F" | "M"} sexe
 * @property {string} avatar_id
 * @property {string} avatar_format
 */

/**
 * Profil sérialisé par `User.json`.
 * @typedef {Omit<StoredUser, "active" | "avatar_id" | "avatar_format"> & {
 *   active: boolean, is_admin: boolean
 * }} UserSearchResult
 */

export class UsersImportError extends Error {
	constructor(code, entry) {
		super(code);
		this.code = code;
		this.entry = entry;
	}
}

export class UsersMutationError extends Error {
	/** @param {"user_already_exists" | "user_not_found" | "admin_deletion_forbidden"} code */
	constructor(code, message) {
		super(message);
		this.code = code;
	}
}

export class UsersStore {
	#database;
	#validate;

	constructor({ database }) {
		this.#database = database;
		const ajv = new Ajv({ allErrors: true });
		ajvFormats(ajv);
		this.#validate = ajv.compile({
			type: "object",
			properties: {
				name: { type: "string" },
				password: { type: "string", minLength: 4 },
				pseudo: { type: "string" },
				active: { type: "boolean", default: true },
				description: { type: "string" },
				sexe: { type: "string", enum: [ "F", "M" ] },
				avatar_id: { type: "string", pattern: "^[A-Za-z0-9_-]+$" },
				avatar_format: { type: "string", pattern: "^[A-Za-z0-9]+$" },
			},
			additionalProperties: false,
			required: [ "name", "password", "pseudo", "description", "sexe", "avatar_id", "avatar_format" ],
		});
	}

	static get initialUser() {
		return {
			name: User.adminName,
			password: "achanger",
			pseudo: "Yod",
			description: "moi",
			sexe: "M",
			avatar_id: "man-06",
			avatar_format: "svg",
			active: true,
		};
	}

	async initialize() {
		if (this.#database.users.getCount() === 0) {
			await this.insert(UsersStore.initialUser);
		}
	}

	authenticate({ name, password }) {
		const { uuid, user } = this.resolve(name);
		if (!user?.active || !safeCompare(name, user.name) ||
			!safeCompare(password, user.password)) {
			return null;
		}
		return uuid;
	}

	checkAuthentification(credentials) {
		return this.authenticate(credentials) !== null;
	}

	/**
	 * Recherche dans le login (`name`), le pseudo (`pseudo`) et la description (`description`).
	 * @param {import("../services/search.js").SearchOptions<StoredUser>} options
	 * @returns {UserSearchResult[]} Profils issus de `User.json`.
	 */
	search({ query, search }) {
		const documents = Array.from(
			/** @type {Iterable<{value: StoredUser}>} */ (this.#database.users.getRange()),
			({ value }) => value,
		);
		return searchDocuments(documents, [ "name", "pseudo", "description" ], { query, search })
			.map((user) => new User(user).json);
	}

	getUserByName({ name }) {
		return this.getUserWithUuidByName({ name })?.user ?? null;
	}

	getUserWithUuidByName({ name }) {
		const { uuid, user } = this.resolve(name);
		return user ? { uuid, user: new User(user) } : null;
	}

	getUserByUuid({ uuid }) {
		const user = this.#database.users.get(uuid);
		return user ? new User(user) : null;
	}

	resolve(name) {
		const hash = createHash("sha256").update(name, "utf8").digest("hex");
		const uuid = this.#database.usersByLogin.get(hash);
		if (uuid === undefined) {
			return { hash };
		}
		const user = this.#database.users.get(uuid);
		if (!user) {
			throw new Error("loginIndexInconsistent");
		}
		if (user.name !== name) {
			throw new Error("loginHashCollision");
		}
		return { hash, uuid, user };
	}

	validateUser(user) {
		if (!this.#validate(user)) {
			const error = new Error("invalidDocument");
			error.reasons = this.#validate.errors.map((reason) => _.omit(reason, "schemaPath"));
			throw error;
		}
	}

	exportUsers() {
		return Array.from(this.#database.users.getRange(), ({ value: user }) => ({
			..._.pick(user, [ "name", "password", "pseudo", "description", "sexe", "avatar_id", "avatar_format" ]),
			// Un ancien document sans active ne permet pas de se connecter.
			active: user.active ?? false,
		}));
	}

	#validateImport(documents) {
		const names = new Set();
		for (const [ index, document ] of documents.entries()) {
			try {
				this.validateUser(document);
			} catch {
				throw new UsersImportError("invalid_user", index + 1);
			}
			if (!Object.hasOwn(document, "active")) {
				throw new UsersImportError("invalid_user", index + 1);
			}
			if (names.has(document.name)) {
				throw new UsersImportError("duplicate_login", index + 1);
			}
			names.add(document.name);
		}
	}

	async importUsers(documents, { replace = false } = {}) {
		this.#validateImport(documents);
		const toImport = replace ?
			documents.filter(({ name }) => name !== User.adminName) : documents;
		if (replace && toImport.length === 0) {
			throw new UsersImportError("no_ordinary_users");
		}

		let committed = false;
		try {
			return await this.#database.run(async() => {
				const result = this.#database.root.transactionSync(() =>
					this.#writeImportedUsers(toImport, replace));
				committed = true;
				await this.#database.flush();
				return result;
			});
		} catch {
			throw new UsersImportError(committed ? "durability_unconfirmed" : "import_not_committed");
		}
	}

	#checkIndexAndRemoveUsers(replace) {
		const { users, usersByLogin } = this.#database;
		// Un index manquant ne doit pas faire passer un compte existant pour un nouveau.
		if (users.getCount() !== usersByLogin.getCount()) {
			throw new Error("loginIndexInconsistent");
		}
		const toRemove = [];
		for (const { key, value } of users.getRange()) {
			const { hash, uuid } = this.resolve(value.name);
			if (uuid !== key) {
				throw new Error("loginIndexInconsistent");
			}
			if (replace && value.name !== User.adminName) {
				toRemove.push({ hash, uuid });
			}
		}
		for (const { hash, uuid } of toRemove) {
			users.removeSync(uuid);
			usersByLogin.removeSync(hash);
		}
		return toRemove.length;
	}

	#writeImportedUsers(documents, replace) {
		const removed = this.#checkIndexAndRemoveUsers(replace);
		let imported = 0;
		for (const document of documents) {
			const { hash, uuid } = this.resolve(document.name);
			if (uuid === undefined) {
				this.#writeNewUser(hash, document);
				imported++;
			}
		}
		return replace ? { number_imported: imported, number_removed: removed } :
			{ number_imported: imported, number_skipped: documents.length - imported };
	}

	#writeNewUser(hash, document) {
		const { users, usersByLogin } = this.#database;
		const uuid = randomUUID();
		if (users.get(uuid) !== undefined) {
			throw new UsersMutationError("user_already_exists", "User UUID already exists");
		}
		users.putSync(uuid, document);
		usersByLogin.putSync(hash, uuid);
	}

	async rebuildLoginIndex() {
		return this.#database.run(async() => {
			const count = this.#database.root.transactionSync(() => {
				this.#database.usersByLogin.clearSync();
				let indexed = 0;
				for (const { key: uuid, value: user } of this.#database.users.getRange()) {
					this.validateUser(user);
					const hash = createHash("sha256").update(user.name, "utf8").digest("hex");
					const existing = this.#database.usersByLogin.get(hash);
					if (existing !== undefined) {
						throw new Error(this.#database.users.get(existing).name === user.name ?
							"alreadyExists" : "loginHashCollision");
					}
					this.#database.usersByLogin.putSync(hash, uuid);
					indexed++;
				}
				return indexed;
			});
			await this.#database.flush();
			return { number_indexed_users: count };
		});
	}

	async insert(userInfos) {
		return this.#database.run(async() => {
			const user = new User(userInfos);
			const profile = user.jsonAll;
			this.validateUser(profile);
			this.#database.root.transactionSync(() => {
				const { hash, uuid } = this.resolve(user.name);
				if (uuid !== undefined) {
					throw new UsersMutationError("user_already_exists", "Login already exists");
				}
				this.#writeNewUser(hash, profile);
			});
			await this.#database.flush();
			return user;
		});
	}

	async update(userUpdateInfos) {
		return this.#database.run(async() => {
			const updated = this.#database.root.transactionSync(() => {
				const { uuid, user } = this.resolve(userUpdateInfos.name);
				if (!user) {
					throw new UsersMutationError("user_not_found", "User not found");
				}
				const result = new User({ ...user, ..._.omitBy(userUpdateInfos, _.isUndefined) });
				const profile = result.jsonAll;
				this.validateUser(profile);
				this.#database.users.putSync(uuid, profile);
				return result;
			});
			await this.#database.flush();
			return updated;
		});
	}

	async delete({ name }) {
		return this.#database.run(async() => {
			this.#database.root.transactionSync(() => {
				const { hash, uuid, user } = this.resolve(name);
				if (!user) {
					throw new UsersMutationError("user_not_found", "User not found");
				}
				if (new User(user).isAdmin) {
					throw new UsersMutationError("admin_deletion_forbidden", "Administrator account cannot be deleted");
				}
				this.#database.users.removeSync(uuid);
				this.#database.usersByLogin.removeSync(hash);
			});
			await this.#database.flush();
		});
	}
}
