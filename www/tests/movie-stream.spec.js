import { test, expect } from "@playwright/test";

const movieUrl = "/api/movies/72545";
const movieContent = "Contenu de test";
const readerAuthorization = `Basic ${btoa("alice:test-alice")}`;

test("diffusion : mêmes droits et même fichier que le téléchargement", async ({ baseURL }) => {
	const get = (action, headers) => fetch(new URL(`${movieUrl}/${action}`, baseURL), { headers });

	for (const action of ["stream", "download"]) {
		for (const credentials of [null, "alice:incorrect"]) {
			const headers = { Range: "bytes=0-3" };
			if (credentials) {
				headers.Authorization = `Basic ${btoa(credentials)}`;
			}
			const response = await get(action, headers);
			expect(response.status).toBe(401);
			expect(response.headers.get("www-authenticate")).toMatch(/^Basic/i);
			expect(response.headers.get("content-range")).toBeNull();
			expect(await response.text()).toBe("");
		}
	}

	const headers = { Authorization: readerAuthorization };
	const stream = await get("stream", headers);
	expect(stream.status).toBe(200);
	expect(stream.headers.get("content-disposition")).toBe("inline");
	expect(stream.headers.get("accept-ranges")).toBe("bytes");
	expect(stream.headers.get("content-length")).toBe(String(movieContent.length));
	expect(stream.headers.get("content-type")).toMatch(/^video\//);
	expect(await stream.text()).toBe(movieContent);

	const download = await get("download", headers);
	expect(download.status).toBe(200);
	expect(download.headers.get("content-disposition")).toBe('attachment; filename="Film de test 01.avi"');
	expect(await download.text()).toBe(movieContent);

	const missing = await fetch(new URL("/api/movies/inconnu/stream", baseURL), { headers });
	expect(missing.status).toBe(404);
	expect(await missing.json()).toEqual({ status: 404, error_description: "Not Found" });
});

test("diffusion : plages de départ, de déplacement et de fin du fichier", async ({ request }) => {
	for (const [range, start, end] of [
		["bytes=0-3", 0, 3],
		["bytes=8-", 8, 14],
		["bytes=-4", 11, 14],
	]) {
		const response = await request.get(`${movieUrl}/stream`, {
			headers: { Authorization: readerAuthorization, Range: range },
		});
		expect(response.status()).toBe(206);
		expect(response.headers()).toMatchObject({
			"accept-ranges": "bytes",
			"content-range": `bytes ${start}-${end}/${movieContent.length}`,
			"content-length": String(end - start + 1),
			"content-disposition": "inline",
		});
		expect(response.headers()["content-encoding"]).toBeUndefined();
		expect(await response.text()).toBe(movieContent.slice(start, end + 1));
	}

	const unsatisfiable = await request.get(`${movieUrl}/stream`, {
		headers: { Authorization: readerAuthorization, Range: `bytes=${movieContent.length}-` },
	});
	expect(unsatisfiable.status()).toBe(416);
	expect(unsatisfiable.headers()["content-range"]).toBe(`bytes */${movieContent.length}`);
	expect(await unsatisfiable.text()).toBe("");
});
