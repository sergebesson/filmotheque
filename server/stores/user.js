import path from "node:path";
import _ from "lodash";

export class User {
	#isAdmin;

	static get adminName() {
		return "serge";
	}

	constructor({
		name, password, pseudo = null, active = true, description, sexe,
		avatar_id: avatarId, avatar_format: avatarFormat = "svg",
	}) {
		this.name = name;
		this.password = password;
		this.pseudo = pseudo || name;
		this.active = active || name === User.adminName;
		this.description = description;
		this.sexe = sexe;
		this.avatarId = avatarId;
		this.avatarFormat = avatarFormat;
		this.#isAdmin = name === User.adminName;

		if (this.avatarId === undefined) {
			const idNumber = _.random(1, 30).toString().padStart(2, "0");
			this.avatarId = `${ this.sexe === "F" ? "woman" : "man" }-${ idNumber }`;
		}
	}

	get isAdmin() {
		return this.#isAdmin;
	}

	get avatarFile() {
		return path.join(import.meta.dirname, `avatars/avatar-${ this.avatarId }.${ this.avatarFormat }`);
	}

	get jsonPublic() {
		return {
			name: this.name,
			pseudo: this.pseudo,
			sexe: this.sexe,
			is_admin: this.isAdmin,
		};
	}

	get json() {
		return {
			name: this.name,
			password: this.password,
			pseudo: this.pseudo,
			active: this.active,
			description: this.description,
			sexe: this.sexe,
			is_admin: this.isAdmin,
		};
	}

	get jsonAll() {
		return {
			name: this.name,
			password: this.password,
			pseudo: this.pseudo,
			active: this.active,
			description: this.description,
			sexe: this.sexe,
			avatar_id: this.avatarId,
			avatar_format: this.avatarFormat,
		};
	}
}
