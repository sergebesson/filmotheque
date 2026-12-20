// @ts-check

/**
 * @typedef {{
 *   path: string,
 *   method?: "get" | "head" | "post" | "patch" | "delete",
 *   params?: Record<string, string | number | boolean>,
 *   data?: unknown,
 *   jsonFile?: File,
 *   keepalive?: boolean,
 *   signal?: AbortSignal,
 *   validateStatus?: (status: number) => boolean,
 * }} ApiRequest
 */

const apiUrl = "/api";

function getApiUrl(path = "") {
	return path ? `${apiUrl}/${path}` : apiUrl;
}

/**
 * Transport sans présentation ni notification métier. Résout { status, data } ("" si vide).
 * path est relatif à l’API, sauf un chemin absolu comme /configuration.
 * params devient une query via URLSearchParams.set.
 * method vaut "get" par défaut. data !== undefined produit un corps JSON et son Content-Type.
 * Le corps reçu est décodé en JSON seulement si non vide et de Content-Type application/json,
 * sinon conservé comme texte. validateStatus accepte les 2xx par défaut, après ce décodage.
 * Rejette les statuts refusés par validateStatus avec error.response = { status, data } ;
 * les erreurs réseau et de décodage JSON sont propagées telles quelles à l'appelant.
 * jsonFile envoie le fichier JSON tel quel.
 * @param {ApiRequest} request
 * @returns {Promise<{status: number, data: unknown}>}
 */
async function callApiBackend({
	path, keepalive, signal, method = "get", params = {}, data, jsonFile,
	validateStatus = (status) => status >= 200 && status < 300,
}) {
	const requestUrl = new URL(path.startsWith("/") ? path : getApiUrl(path), document.baseURI);
	for (const [name, value] of Object.entries(params)) {
		requestUrl.searchParams.set(name, String(value));
	}
	/** @type {Record<string, string>} */
	const headers = { Accept: "application/json" };
	if (data !== undefined || jsonFile !== undefined) {
		headers["Content-Type"] = "application/json";
	}
	const response = await fetch(requestUrl, {
		method: method.toUpperCase(), headers,
		...(keepalive && { keepalive }),
		...(signal && { signal }),
		body: jsonFile ?? JSON.stringify(data),
		// Ne pas resoumettre le fichier si le serveur répond par une redirection.
		...(jsonFile && { redirect: "error" }),
	});
	const text = await response.text();
	const result = {
		status: response.status,
		data: text && response.headers.get("content-type")?.includes("application/json") ?
			JSON.parse(text) : text,
	};
	if (!validateStatus(result.status)) {
		throw Object.assign(new Error(`Request failed with status code ${result.status}`), { response: result });
	}
	return result;
}

export { callApiBackend, getApiUrl };
