// @ts-check

import _ from "lodash";
import removeAccents from "remove-accents";

/**
 * Prédicat Lodash : fonction dont le résultat est interprété comme un booléen,
 * objet de correspondance partielle, paire chemin-valeur ou nom de propriété.
 * @template T
 * @typedef {((document: T, index: number, documents: T[]) => unknown)
 *   | Record<string, unknown>
 *   | readonly [import("lodash").PropertyPath, unknown]
 *   | import("lodash").PropertyName} SearchPredicate
 */

/**
 * @template T
 * @typedef {object} SearchOptions
 * @property {SearchPredicate<T> | null} [query] Sans prédicat, tous les documents sont candidats.
 * @property {unknown} [search] Texte recherché. Une valeur non textuelle équivaut à une chaîne vide.
 */

/**
 * @template {object} T
 * @param {T[]} documents Documents à parcourir.
 * @param {readonly import("lodash").PropertyPath[]} properties Chemins des champs concaténés dans l’ordre indiqué.
 * @param {SearchOptions<T>} options
 * @returns {T[]} Documents correspondants, dans leur ordre d’origine.
 */
export function searchDocuments(documents, properties, { query, search = "" }) {
	const searchString = _.isString(search) ? search.trim() : "";
	// Le « d » de l’échappement du tiret intervient dans la mise en minuscules contextuelle du sigma grec.
	const filter = RegExp(removeAccents(searchString)
		.replace(/[|\\{}()[\]^$+*?.]/g, "\\$&")
		.replace(/-/g, "\\x2d")
		.toLowerCase().replace(/\s+/g, ".*"));
	// Les types de Lodash omettent les chemins en tableau et limitent le retour des fonctions à boolean.
	return /** @type {(items: T[], predicate?: SearchPredicate<T> | null) => T[]} */ (_.filter)(
		documents, query,
	).filter((document) => {
		const text = properties.reduce((/** @type {string} */ result, property) =>
			`${result} ${_.get(document, property, "")}`, "")
			.trim().replace(/[\s\uFEFF\xA0]{2,}/g, " ");
		return filter.test(removeAccents(text).toLowerCase());
	});
}
