import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Buffer } from "node:buffer";
import { isDeepStrictEqual } from "node:util";
import { test as base, expect } from "@playwright/test";
import { active, inactive, startTransferFixture } from "./transfer-fixture.js";

const importPath = "/api/users/admin/import";
const exportPath = "/api/users/admin/export";
const transferPath = /#\/users\/transfer$/;

const test = base.extend({
	switchFixture: async ({ baseURL }, use) => {
		if (baseURL !== "http://localhost:4173") { throw new Error("Le transfert doit être testé sur les fixtures de 4173."); }
		const root = await mkdtemp(join(tmpdir(), "filmotheque-playwright-transfer-"));
		let server;
		try {
			await use(async (name, options) => {
				await server?.close();
				server = undefined;
				const directory = join(root, name);
				await mkdir(directory);
				server = await startTransferFixture(directory, options);
				return server;
			});
		} finally {
			try { await server?.close(); }
			finally { await rm(root, { recursive: true, force: true }); }
		}
	},
});

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem("last_version", "999.0.0"));
});

async function openMenuEntry(page, name) {
	await page.getByRole("button", { name: "Menu", exact: true }).click();
	await page.getByRole("link", { name, exact: true }).click();
}

async function selectFile(page, file) {
	const picker = page.waitForEvent("filechooser");
	await page.getByRole("button", { name: /^(Choisir un fichier|Changer de fichier)$/ }).click();
	await (await picker).setFiles(file);
}

function askConfirmation(page) {
	return page.getByRole("button", { name: "Importer les comptes", exact: true }).click();
}

function confirmImport(page) {
	return page.getByRole("button", { name: "Confirmer l’import", exact: true }).click();
}

async function readJson(request, path) {
	const response = await request.get(path);
	expect(response.status()).toBe(200);
	return response.json();
}

async function downloadTransferSource(page, switchFixture) {
	await switchFixture("source", { movieCount: 1, transferSource: true });
	await page.goto("/#/movies");
	await openMenuEntry(page, "import / export");
	await expect(page.getByRole("heading", { name: "Exporter les utilisateurs" })).toBeVisible();
	await expect(page.getByText(/mots de passe en clair/)).toBeInViewport();
	const downloadEvent = page.waitForEvent("download");
	await page.getByRole("button", { name: "Télécharger le JSON" }).click();
	const download = await downloadEvent;
	const filename = download.suggestedFilename();
	expect(filename).toMatch(/^filmotheque-utilisateurs-\d{4}-\d{2}-\d{2}\.json$/);
	const downloadedFile = { name: filename, mimeType: "application/json", buffer: await readFile(await download.path()) };
	await download.delete();
	return downloadedFile;
}

test("transfert : le téléchargement de la source est réimportable sans écrasement", async ({
	page, request, browser, baseURL, viewport, isMobile, hasTouch, switchFixture,
}, testInfo) => {
	const downloadedFile = await downloadTransferSource(page, switchFixture);
	await switchFixture("destination", { movieCount: 2 });
	const listPath = "/api/users?page=1&page_size=20";
	const before = (await readJson(request, listPath)).users;
	const catalogue = await readJson(request, "/api/movies?page_size=20");
	expect(catalogue.movies).toHaveLength(2);
	await page.goto("/#/users/list", { waitUntil: "domcontentloaded" });
	// Le hash seul ne recharge pas le document après le changement de serveur.
	await page.reload();
	await expect(page.locator(".user-list").getByText("alice", { exact: true })).toBeVisible();
	const requests = [];
	page.on("request", req => requests.push(new URL(req.url()).pathname));
	await openMenuEntry(page, "import / export");
	await page.getByRole("tab", { name: "Importer" }).click();
	await selectFile(page, downloadedFile);
	await expect(page.getByText(downloadedFile.name, { exact: true })).toBeVisible();
	await expect(page.getByText("4 compte(s) dans le fichier")).toBeVisible();
	await askConfirmation(page);
	const dialog = page.getByRole("dialog", { name: "Confirmer l’import" });
	await expect(dialog).toContainText(/Seuls les comptes dont le login est absent/);
	await dialog.getByRole("button", { name: "Annuler" }).click();
	await expect(dialog).not.toBeVisible();
	expect(requests.filter(url => url === importPath)).toHaveLength(0);

	// Retenir la requête sans remplacer sa réponse : le vrai serveur exécutera l’import.
	let pending;
	await page.route(`**${importPath}`, route => { pending = route; }, { times: 1 });
	await askConfirmation(page);
	await confirmImport(page);
	await expect.poll(() => Boolean(pending)).toBe(true);
	await expect(page.getByRole("tab", { name: "Exporter" })).toBeDisabled();
	await expect(page.getByRole("button", { name: "Importer les comptes" })).toBeDisabled();
	expect(pending.request().postDataBuffer()?.equals(downloadedFile.buffer), "Envoi du fichier original").toBe(true);
	await pending.continue();
	const result = page.getByRole("status").filter({ hasText: "Comptes ajoutés : 2 · Comptes ignorés : 2" });
	await expect(result).toBeInViewport();
	await page.screenshot({ path: testInfo.outputPath("transfert-bilan.png"), animations: "disabled" });
	expect(requests.filter(url => url === importPath)).toHaveLength(1);
	expect(requests).not.toContain("/api/users");
	await openMenuEntry(page, "gestion des utilisateurs");
	for (const user of [active, inactive]) {
		await expect(page.locator(".user-list").getByText(user.name, { exact: true })).toBeVisible();
	}
	await openMenuEntry(page, "import / export");
	await page.getByRole("tab", { name: "Importer" }).click();
	await selectFile(page, downloadedFile);
	await askConfirmation(page);
	await confirmImport(page);
	await expect(page.getByRole("status").filter({ hasText: "Comptes ajoutés : 0 · Comptes ignorés : 4" })).toBeInViewport();
	expect(requests.filter(url => url === importPath)).toHaveLength(2);

	const after = (await readJson(request, listPath)).users;
	expect(after.map(user => user.name).sort()).toEqual(["alice", active.name, inactive.name, "bruno", "serge"]);
	for (const original of before) {
		const actual = after.find(user => user.name === original.name);
		expect({ ...actual, password: undefined }).toEqual({ ...original, password: undefined });
		expect(actual?.password === original.password, `Mot de passe inchangé pour ${original.name}`).toBe(true);
	}
	expect(await readJson(request, "/api/movies?page_size=20")).toEqual(catalogue);

	for (const [user, status] of [[active, 200], [inactive, 401]]) {
		const reader = await browser.newContext({ baseURL, viewport, isMobile, hasTouch,
			httpCredentials: { username: user.name, password: user.password } });
		try {
			const profile = await reader.request.get("/api/users/me");
			expect(profile.status()).toBe(status);
			if (status !== 200) { continue; }
			expect((await profile.json()).name).toBe(user.name);
			const readerPage = await reader.newPage();
			await readerPage.addInitScript(() => localStorage.setItem("last_version", "999.0.0"));
			const calls = [];
			readerPage.on("request", req => calls.push(new URL(req.url()).pathname));
			await readerPage.goto("/#/users/transfer");
			await expect(readerPage).toHaveURL(/#\/movies$/);
			await expect(readerPage.getByText("Film de test 01", { exact: true })).toBeVisible();
			await expect(readerPage.getByRole("button", { name: "Menu", exact: true })).toHaveCount(0);
			await expect(readerPage.getByRole("region", { name: "Import / export des utilisateurs" })).toHaveCount(0);
			expect(calls.filter(url => url.startsWith("/api/users/admin/"))).toEqual([]);
		} finally { await reader.close(); }
	}
});

test("export : seul le succès avec pièce jointe déclenche un téléchargement", async ({ page, switchFixture }, testInfo) => {
	const { setInvalidExport } = await switchFixture("source", { movieCount: 0 });
	await page.goto("/#/users/transfer");
	const button = page.getByRole("button", { name: "Télécharger le JSON" });
	const error = page.getByRole("dialog", { name: "ERREUR", exact: true });
	const downloads = [];
	page.on("download", download => downloads.push(download.suggestedFilename()));
	const sentinel = "diagnostic-confidentiel";
	const attachment = 'attachment; filename="filmotheque-utilisateurs-2026-01-02.json"';
	await setInvalidExport(sentinel); // OpenAPI rejette le corps après la pose de l’en-tête.
	try {
		const failed = page.waitForResponse(response => new URL(response.url()).pathname === exportPath);
		await button.click();
		expect((await failed).status()).toBe(500);
		await expect(error).toContainText("Aucun fichier n’a été téléchargé.");
		await expect(error).not.toContainText(sentinel);
		await error.screenshot({ path: testInfo.outputPath("export-refuse.png"), animations: "disabled" });
		await error.getByRole("button", { name: "OK", exact: true }).click();
	} finally {
		await setInvalidExport();
	}
	for (const [status, contentDisposition] of [[200, undefined], [200, attachment.replace("attachment", "inline")], [202, attachment]]) {
		await page.route(`**${exportPath}`, route => route.fulfill({
			status,
			headers: contentDisposition ? { "Content-Disposition": contentDisposition } : {},
			json: { error_description: sentinel },
		}), { times: 1 });
		await button.click();
		await expect(error).toContainText("Aucun fichier n’a été téléchargé.");
		await expect(error).not.toContainText(sentinel);
		await error.getByRole("button", { name: "OK", exact: true }).click();
	}
	expect(downloads).toEqual([]);
	const success = page.waitForEvent("download");
	await button.click();
	const download = await success;
	expect(downloads).toEqual([download.suggestedFilename()]);
	await download.delete();
});

test("transfert : refus local et serveur, interruption réseau et reprise sur place", async ({
	page, request, switchFixture,
}, testInfo) => {
	await switchFixture("destination", { movieCount: 1 });
	const secret = "fixture-sentinelle-confidentielle";
	const valid = { ...active, password: secret, pseudo: active.name, active: true, avatar_id: "woman-03", avatar_format: "svg" };
	const envelope = users => JSON.stringify({ format: "filmotheque-users", version: 1, users });
	const file = (name, text) => ({ name, mimeType: "application/json", buffer: Buffer.from(text) });
	const validFile = file("valide.json", envelope([valid]));
	const missingDescription = { ...valid, name: inactive.name, description: undefined };
	let posts = 0;
	page.on("request", req => {
		if (new URL(req.url()).pathname === importPath && req.method() === "POST") { posts++; }
	});
	await page.goto("/#/users/transfer");
	await page.getByRole("tab", { name: "Importer" }).click();
	for (const [payload, message] of [
		[file("illisible.json", `{"password":"${secret}"`), /Fichier illisible ou invalide/],
		[file("trop-grand.json", envelope([valid]).padEnd(100 * 1024 + 1)), /dépasse la taille maximale/],
	]) {
		await selectFile(page, payload);
		await expect(page.getByText(message)).toBeInViewport();
		await expect(page.getByRole("button", { name: "Importer les comptes" })).toBeDisabled();
	}
	expect(posts).toBe(0);

	await selectFile(page, file("description-absente.json", envelope([valid, missingDescription])));
	await askConfirmation(page);
	const rejected = page.waitForResponse(response => new URL(response.url()).pathname === importPath);
	await confirmImport(page);
	expect((await rejected).status()).toBe(400);
	const error = page.getByRole("dialog", { name: "ERREUR", exact: true });
	await expect(error).toContainText("ne respecte pas le format de transfert Filmothèque v1. Aucun compte n’a été modifié.");
	await expect(error).not.toContainText(secret);
	await expect(error).not.toContainText(".body.users");
	await error.screenshot({ path: testInfo.outputPath("transfert-refus.png"), animations: "disabled" });
	await error.getByRole("button", { name: "OK", exact: true }).click();
	for (const user of [active, inactive]) {
		expect((await request.head(`/api/users/${user.name}`)).status()).toBe(404);
	}
	await expect(page).toHaveURL(transferPath);
	expect(posts).toBe(1);

	await selectFile(page, file("avatar-invalide.json", envelope([valid, { ...valid, name: inactive.name, avatar_id: "../avatar" }])));
	await askConfirmation(page);
	await confirmImport(page);
	await expect(error).toContainText("Entrée n° 2 : Compte invalide. Aucun compte n’a été modifié.");
	await expect(error).not.toContainText("../avatar");
	await error.screenshot({ path: testInfo.outputPath("transfert-entree-invalide.png"), animations: "disabled" });
	await error.getByRole("button", { name: "OK", exact: true }).click();

	await page.route(`**${importPath}`, async route => {
		// Le vrai serveur applique l’import ; le navigateur ne reçoit pas son bilan.
		try { await route.fetch(); } finally { await route.abort("failed"); }
	}, { times: 1 });
	await selectFile(page, validFile);
	await askConfirmation(page);
	await confirmImport(page);
	await expect(error).toContainText(/Vérifiez la liste des utilisateurs avant toute nouvelle tentative/);
	await expect(error).not.toContainText(secret);
	await expect(error).not.toContainText("Aucun compte n’a été modifié");
	await error.screenshot({ path: testInfo.outputPath("transfert-reponse-perdue.png"), animations: "disabled" });
	await error.getByRole("button", { name: "OK", exact: true }).click();
	await expect(page.getByRole("button", { name: "Importer les comptes" })).toBeDisabled();
	expect((await request.head(`/api/users/${active.name}`)).status()).toBe(204);
	expect(posts).toBe(3);

	await selectFile(page, validFile);
	await askConfirmation(page);
	await confirmImport(page);
	await expect(page.getByRole("status").filter({ hasText: "Comptes ajoutés : 0 · Comptes ignorés : 1" })).toBeInViewport();
	await expect(page).toHaveURL(transferPath);
	expect(posts).toBe(4);
});

test("remplacement : vrai téléchargement, confirmation distincte et échecs sans renvoi", async ({
	page, request, browser, baseURL, switchFixture,
}, testInfo) => {
	const downloadedFile = await downloadTransferSource(page, switchFixture);
	const { setIndexWriteFailure, setFlushFailure } = await switchFixture("destination", { movieCount: 2 });
	const readUsers = async () => (await readJson(request, "/api/users?page=1&page_size=20")).users;
	const moviePath = "/api/movies?page_size=20";
	const before = await readUsers();
	const catalogue = await readJson(request, moviePath);
	expect(catalogue.movies).toHaveLength(2);
	const alice = {
		name: "alice", pseudo: "Alice source", password: "fixture-remplacement",
		active: true, description: "", sexe: "F", avatar_id: "woman-03", avatar_format: "svg",
	};
	const file = (name, users) => ({
		name, mimeType: "application/json",
		buffer: Buffer.from(JSON.stringify({ format: "filmotheque-users", version: 1, users })),
	});
	const calls = [];
	page.on("request", req => {
		const url = new URL(req.url());
		if (url.pathname === importPath && req.method() === "POST") {
			calls.push({ mode: url.searchParams.get("mode"), original: req.postDataBuffer()?.equals(downloadedFile.buffer) });
		}
	});
	await page.goto("/#/users/list");
	await page.reload(); // Le changement de hash ne recharge pas le document de la source.
	const list = page.locator(".user-list");
	const bruno = list.getByText("bruno", { exact: true });
	await expect(bruno).toBeVisible();
	await openMenuEntry(page, "import / export");
	await page.getByRole("tab", { name: "Importer" }).click();
	const replace = page.getByRole("button", { name: "Remplacer les comptes", exact: true });
	await expect(replace).toBeDisabled();
	await expect(page.getByText(/Par défaut, seuls les comptes manquants/)).toBeInViewport();
	await page.screenshot({ path: testInfo.outputPath("remplacement-defaut.png"), animations: "disabled" });

	await selectFile(page, downloadedFile);
	await expect(page.getByText(downloadedFile.name, { exact: true })).toBeVisible();
	await expect(page.getByText("4 compte(s) dans le fichier")).toBeVisible();
	await replace.click();
	const dialog = page.getByRole("dialog", { name: "Confirmer le remplacement" });
	const confirmReplace = dialog.getByRole("button", { name: "Confirmer le remplacement" });
	await expect(dialog).toContainText(/absents du fichier seront supprimés et ceux de même login seront remplacés/);
	await expect(dialog.getByText("Exportez d’abord les comptes de destination.")).toBeInViewport();
	await expect(confirmReplace).toBeInViewport();
	await page.screenshot({ path: testInfo.outputPath("remplacement-confirmation.png"), animations: "disabled" });
	await dialog.getByRole("button", { name: "Annuler" }).click();
	await expect(dialog).not.toBeVisible();
	expect(calls).toEqual([]);
	await askConfirmation(page);
	const addDialog = page.getByRole("dialog", { name: "Confirmer l’import" });
	await expect(addDialog).toContainText(/Seuls les comptes dont le login est absent/);
	await addDialog.getByRole("button", { name: "Annuler" }).click();
	expect(calls).toEqual([]);

	const error = page.getByRole("dialog", { name: "ERREUR", exact: true });
	await setIndexWriteFailure(true);
	try {
		await replace.click();
		await confirmReplace.click();
		await expect(error).toContainText("L’import a échoué. Aucun compte n’a été modifié.");
		await error.getByRole("button", { name: "OK", exact: true }).click();
		await expect(replace).toBeDisabled();
		expect(isDeepStrictEqual(await readUsers(), before), "Comptes inchangés après le rollback").toBe(true);
		expect(calls).toEqual([{ mode: "replace", original: true }]);
	} finally {
		await setIndexWriteFailure(false);
	}

	await selectFile(page, downloadedFile);
	await replace.click();
	await confirmReplace.click();
	const result = page.getByRole("status").filter({ hasText: "Comptes retirés : 2 · Comptes importés : 3" });
	await expect(result).toBeInViewport();
	await page.screenshot({ path: testInfo.outputPath("remplacement-bilan.png"), animations: "disabled" });
	expect(calls).toEqual(Array(2).fill({ mode: "replace", original: true }));
	await openMenuEntry(page, "gestion des utilisateurs");
	await expect(list.getByText("alice", { exact: true })).toBeVisible();
	await expect(bruno).toHaveCount(0);
	const replaced = await readUsers();
	expect(replaced.map(({ name }) => name).sort()).toEqual(["alice", active.name, inactive.name, "serge"]);
	expect(replaced.find(({ name }) => name === "alice")?.pseudo).toBe("Alice source");
	const admin = users => users.find(({ name }) => name === "serge");
	expect(isDeepStrictEqual(admin(replaced), admin(before)), "Profil administrateur de destination inchangé").toBe(true);
	expect(await readJson(request, "/api/users/me")).toMatchObject({ name: "serge", is_admin: true });
	expect(await readJson(request, moviePath)).toEqual(catalogue);
	for (const [user, enabled] of [[active, true], [inactive, false]]) {
		const imported = replaced.find(({ name }) => name === user.name);
		expect({ active: imported?.active, description: imported?.description }).toEqual({ active: enabled, description: "" });
		const reader = await browser.newContext({ baseURL, httpCredentials: { username: user.name, password: user.password } });
		try {
			const profile = await reader.request.get("/api/users/me");
			expect(profile.status()).toBe(enabled ? 200 : 401);
			if (enabled) { expect((await profile.json()).name).toBe(user.name); }
		} finally { await reader.close(); }
	}

	await openMenuEntry(page, "import / export");
	await page.getByRole("tab", { name: "Importer" }).click();
	await selectFile(page, file("sans-compte-ordinaire.json", []));
	await replace.click();
	await confirmReplace.click();
	await expect(error).toContainText(/Remplacement refusé : le fichier doit contenir au moins un compte autre que l’administrateur/);
	await expect(error).toContainText("Aucun compte n’a été modifié.");
	await error.screenshot({ path: testInfo.outputPath("remplacement-refuse.png"), animations: "disabled" });
	await error.getByRole("button", { name: "OK", exact: true }).click();
	expect(isDeepStrictEqual(await readUsers(), replaced), "Comptes inchangés après le refus").toBe(true);

	await setFlushFailure(true);
	try {
		await selectFile(page, file("autre-source.json", [{ ...alice, pseudo: "Alice après commit" }]));
		await replace.click();
		await confirmReplace.click();
		await expect(error).toContainText(/Les changements peuvent déjà être visibles/);
		await expect(error).toContainText(/Vérifiez la liste des utilisateurs avant toute nouvelle tentative/);
		await expect(error).not.toContainText("Aucun compte n’a été modifié.");
		await expect(error).not.toContainText(alice.password);
		await expect(error).not.toContainText("Échec de synchronisation injecté");
		await error.screenshot({ path: testInfo.outputPath("remplacement-durabilite.png"), animations: "disabled" });
		await error.getByRole("button", { name: "OK", exact: true }).click();
		await expect(replace).toBeDisabled();
	} finally {
		await setFlushFailure(false);
	}
	const after = await readUsers();
	expect(after.map(({ name, pseudo }) => ({ name, pseudo }))).toEqual([
		{ name: "alice", pseudo: "Alice après commit" }, { name: "serge", pseudo: "Administrateur" },
	]);
	expect(calls).toEqual([true, true, false, false].map(original => ({ mode: "replace", original })));
});
