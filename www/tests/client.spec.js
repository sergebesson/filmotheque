import { test as base, expect } from "@playwright/test";
import { saveScreenshot } from "./screenshot.js";

const test = base.extend({
	lastVersion: ["999.0.0", { option: true }],
	usersToCleanUp: async ({ request }, use) => {
		const names = [];
		// Le teardown garde request ouvert et dispose d'un budget après un timeout du test.
		await use(names);
		for (const name of names) {
			const url = `/api/users/${encodeURIComponent(name)}`;
			const status = (await request.head(url)).status();
			expect.soft([204, 404], `Nettoyage de ${name}`).toContain(status);
			if (status === 204) { expect.soft((await request.delete(url)).status()).toBe(204); }
		}
	},
	browserErrors: [async ({ context }, use) => {
		const errors = [];
		// Le contexte observe aussi les nouvelles pages, avant leur premier script.
		const onError = webError => errors.push({
			url: webError.page()?.url(), error: webError.error().stack || webError.error().message,
		});
		context.on("weberror", onError);
		try { await use(); }
		finally {
			context.off("weberror", onError);
			// Les erreurs HTTP traitées n'autorisent aucune exception JavaScript non interceptée.
			expect(errors, "Exceptions JavaScript non interceptées dans le navigateur").toEqual([]);
		}
	}, { auto: true }],
});

test.beforeEach(async ({ page, lastVersion }) => {
	await page.addInitScript(version => {
		// Initialiser seulement la première visite pour conserver la persistance au rechargement.
		if (version !== null && localStorage.getItem("last_version") === null) {
			localStorage.setItem("last_version", version);
		}
	}, lastVersion);
});

test.afterEach(async ({ page }) => {
	await expect(page.getByRole("dialog", { name: "ERREUR", exact: true })).toHaveCount(0);
});

// Couvrir toutes les variantes sur ordinateur et les cas représentatifs sur mobile.
function coverage(includeMobile) {
	return { tag: includeMobile ? [] : ["@desktopOnly"] };
}

for (const scenario of [
	{ previous: "1.9.0", version: "1.10.0", opens: true, mobile: true },
	{ previous: "1.10.0", version: "1.9.0", opens: false },
	{ previous: "2.0.0", version: "10.0.0", opens: true },
	{ previous: "10.0.0", version: "2.0.0", opens: false },
	{ previous: "1.99.0", version: "2.0.0", opens: true },
	{ previous: "1.4.14", version: "1.4.14", opens: false },
	{ previous: "1.4.14", version: "1.4.15", opens: false, mobile: true },
	{ previous: null, version: "1.4.14", opens: true },
	{ previous: "1.9.0", version: "1.10.0", opens: false, flash: "" },
]) {
	test.describe(`flash : ${scenario.previous ?? "première visite"} vers ${scenario.version}${scenario.flash === "" ? " sans contenu" : ""}`, () => {
		test.use({ lastVersion: scenario.previous });
		test("ouverture automatique selon major/minor et persistance", coverage(scenario.mobile), async ({ page }) => {
			await page.route("**/api/infos", route => route.fulfill({ json: {
				version: scenario.version, number_of_movies: 24, flash: scenario.flash ?? "<p>Annonce de test</p>",
			} }));
			await page.goto("/#/movies");
			// Le titre est appliqué après réception des informations, même si la version est inchangée.
			await expect(page).toHaveTitle(`filmothèque ${scenario.version} - 24 films`);
			await expect.poll(() => page.evaluate(() => localStorage.getItem("last_version"))).toBe(scenario.version);
			const flash = page.getByRole("dialog", { name: `Filmotheque version: ${scenario.version}`, exact: true });
			if (scenario.opens) {
				await expect(flash).toBeVisible();
				await expect(flash).toContainText("Annonce de test");
			} else {
				await expect(flash).toHaveCount(0);
			}
		});
	});
}

test.describe("flash : fermeture et consultation ultérieure", () => {
	test.use({ lastVersion: "1.9.0" });
	test("pas de réouverture au rechargement, ouverture manuelle possible", async ({ page }) => {
		await page.route("**/api/infos", route => route.fulfill({ json: {
			version: "1.10.0", number_of_movies: 24, flash: "<p>Annonce de test</p>",
		} }));
		await page.goto("/#/movies");
		const flash = page.getByRole("dialog", { name: "Filmotheque version: 1.10.0", exact: true });
		await expect(flash).toBeVisible();
		await flash.getByRole("button", { name: "OK", exact: true }).click();
		await expect(flash).not.toBeVisible();
		await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeFocused();
		await page.reload();
		await expect(page).toHaveTitle("filmothèque 1.10.0 - 24 films");
		await expect.poll(() => page.evaluate(() => localStorage.getItem("last_version"))).toBe("1.10.0");
		await expect(flash).toHaveCount(0);
		await page.getByRole("button", { name: "Profil", exact: true }).click();
		await page.getByText("à propos", { exact: true }).click();
		await expect(flash).toBeVisible();
		await expect(flash).toContainText("Annonce de test");
		const credits = flash.getByRole("region", { name: "Crédits" });
		await expect(credits).toContainText("Filmothèque utilise l’API de TMDB sans être approuvée ni certifiée par TMDB.");
		await expect.poll(() => credits.getByRole("img", { name: "The Movie Database" }).evaluate(img => img.naturalWidth))
			.toBeGreaterThan(0);
		await flash.getByRole("button", { name: "OK", exact: true }).click();
		await expect(flash).not.toBeVisible();
		await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeFocused();
	});
});

test("films : la recherche reçoit le focus après rechargement et affichage du profil", async ({ page }) => {
	await page.goto("/#/movies");
	const search = page.locator(".movie-list-tools-bar input");
	await expect(search).toBeFocused();
	const loadAll = page.getByRole("button", { name: "Tout charger", exact: true });
	await expect(loadAll).toBeEnabled();
	await loadAll.focus();
	await expect(loadAll).toBeFocused();

	let releaseProfile;
	const pendingProfile = new Promise(resolve => { releaseProfile = resolve; });
	await page.route("**/api/users/me", async route => {
		await pendingProfile;
		await route.continue();
	}, { times: 1 });
	try {
		await page.reload();
		await expect(search).toBeAttached();
		await expect(search).toBeHidden();
	} finally {
		releaseProfile();
	}
	await expect(search).toBeFocused();
	await page.keyboard.type("Film de test 17");
	await expect(search).toHaveValue("Film de test 17");
});

test("films : la navigation clavier utilise la nouvelle recherche après un détour par les utilisateurs", async ({ page }) => {
	await page.goto("/#/movies");
	const search = page.locator(".movie-list-tools-bar input");
	await expect(search).toBeFocused();
	await page.evaluate(() => { location.hash = "/users/list"; });
	await expect(page.locator(".user-tools-bar input")).toBeVisible();
	await page.evaluate(() => { location.hash = "/movies"; });
	await expect(page.locator(".movie-list-item-selected")).toContainText("Film de test 01");
	await search.press("ArrowDown");
	await expect(page.locator(".movie-list-item-selected")).toContainText("Film de test 02");
	await expect(search).toBeFocused();
});

test("films : pagination, recherche et chargement complet", async ({ page }, testInfo) => {
	await page.setViewportSize({ ...page.viewportSize(), height: 400 });
	await page.goto("/");
	const list = page.locator(".movie-list .infinite-list");
	const rows = page.locator(".movie-list-item");
	const search = page.getByRole("textbox", { name: "Rechercher...", exact: true });
	await expect(page.getByText("Film de test 01", { exact: true })).toBeVisible();
	await expect(page.getByRole("button", { name: "Film de test 01", exact: true })).toHaveAttribute("aria-current", "true");
	await expect(search).toBeFocused();
	await expect(rows).toHaveCount(6);
	expect(await list.evaluate(el => el.scrollTop)).toBe(0);
	await expect(page.getByText("17 mars 2026", { exact: true })).toBeVisible();
	await expect(page.getByText("Film de test 01.avi - 1 Mio", { exact: true })).toBeVisible();
	await saveScreenshot(page, testInfo, "movies.png");
	await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
	await expect(rows).toHaveCount(9);
	await expect(search).toBeFocused();
	await page.keyboard.type("Film de test 17");
	await expect(rows).toHaveCount(1);
	await expect(page.getByText("Film de test 17", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Effacer la recherche", exact: true }).click();
	await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toHaveValue("");
	await expect(rows).toHaveCount(6);
	await page.getByRole("textbox", { name: "Rechercher...", exact: true }).fill("Introuvable");
	await expect(page.getByText("Aucun film", { exact: true })).toBeVisible();
	await saveScreenshot(page, testInfo, "empty.png");
	await page.getByRole("button", { name: "Tout charger", exact: true }).click();
	await expect(rows).toHaveCount(24);
	await expect(search).toBeFocused();
	await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toHaveValue("");
});

test("films : une recherche et son effacement remontent en haut de la liste", async ({ page }) => {
	await page.setViewportSize({ ...page.viewportSize(), height: 200 });
	await page.goto("/#/movies");
	const list = page.locator(".movie-list .infinite-list");
	const search = page.getByRole("textbox", { name: "Rechercher...", exact: true });
	const scrollTop = () => list.evaluate(element => element.scrollTop);
	await expect(list.getByText("Film de test 02", { exact: true })).toBeVisible();
	for (const [query, result] of [["Film de test 1", "Film de test 10"], ["", "Film de test 02"]]) {
		// Garder assez de place sous la zone visible pour ne pas déclencher la pagination.
		await list.evaluate(element => { element.scrollTop = 25; });
		expect(await scrollTop()).toBeGreaterThan(0);
		await search.fill(query);
		await expect(list.getByText(result, { exact: true })).toBeVisible();
		await expect.poll(scrollTop).toBe(0);
	}
});

async function expectShortcutTooltip(action, text) {
	await action.focus();
	await expectTooltip(action, text);
}

async function expectTooltip(action, text) {
	const page = action.page();
	await expect(action).toHaveAttribute("aria-describedby", /\S+/);
	const id = await action.getAttribute("aria-describedby");
	const tooltip = page.getByRole("tooltip").and(page.locator(`[id="${id}"]`));
	await expect(tooltip).toBeVisible();
	await expect(tooltip).toHaveText(text);
}

test("films : raccourcis de téléchargement et de visionnage", async ({ page }, testInfo) => {
	await page.goto("/#/movies");
	const search = page.getByRole("textbox", { name: "Rechercher...", exact: true });
	const title = "Film de test 17";
	await search.fill(title);
	await expect(page.getByRole("button", { name: title, exact: true })).toHaveAttribute("aria-current", "true");
	const listDownload = page.waitForEvent("download");
	await page.keyboard.press("Control+Enter");
	expect((await listDownload).suggestedFilename()).toBe(`${title}.avi`);
	await expect(search).toBeFocused();
	await page.keyboard.press("Alt+Enter");
	const player = page.getByRole("dialog", { name: title, exact: true });
	await expect(player).toBeVisible();
	await player.getByRole("button", { name: "Fermer", exact: true }).click();
	await expect(search).toBeFocused();

	await page.keyboard.press("Enter");
	const detail = page.getByRole("region", { name: title, exact: true });
	const heading = detail.getByRole("heading", { name: title, exact: true });
	const navigationFocus = testInfo.project.name === "mobile" ? heading : search;
	await expect(navigationFocus).toBeFocused();
	const watch = detail.getByRole("button", { name: "Regarder en streaming", exact: true });
	await expectShortcutTooltip(watch, "Regarder en streaming · Alt + Entrée");
	const download = detail.getByRole("button", { name: "Télécharger", exact: true });
	await expectShortcutTooltip(download, "Télécharger · Ctrl + Entrée");
	const detailDownload = page.waitForEvent("download");
	await page.keyboard.press("Control+Enter");
	expect((await detailDownload).suggestedFilename()).toBe(`${title}.avi`);
	await expect(navigationFocus).toBeFocused();
	await page.keyboard.press("Alt+Enter");
	await expect(player).toBeVisible();
});

test("films : liens externes désactivés sans identifiant", async ({ page }, testInfo) => {
	await page.route("**/api/movies?*", async route => {
		const response = await route.fetch();
		const body = await response.json();
		for (const movie of body.movies) {
			if (["72545", "72547"].includes(movie._id)) { delete movie.allocine_id; }
			if (["72546", "72547"].includes(movie._id)) { delete movie.imdb_id; }
		}
		await route.fulfill({ response, json: body });
	});
	await page.goto("/#/movies");
	await page.evaluate(() => {
		window.open = () => { throw new Error("Ouverture inattendue d’un lien externe"); };
	});
	const mobile = testInfo.project.name === "mobile";
	for (const [number, allocine, imdb] of [["01", false, true], ["02", true, false], ["03", false, false]]) {
		const name = `Actions pour Film de test ${number}`;
		if (mobile) { await page.getByRole("button", { name, exact: true }).tap(); }
		const actions = page.getByRole("group", { name, exact: true });
		for (const [label, enabled] of [["TMDB", true], ["AlloCiné", allocine], ["IMDb", imdb]]) {
			const button = actions.getByRole("button", { name: label, exact: true });
			await expect(button).toBeVisible();
			await expect(button).toBeEnabled({ enabled });
			if (!enabled) { await button.dispatchEvent("auxclick", { button: 1 }); }
		}
		if (mobile) {
			await page.keyboard.press("Escape");
			await expect(actions).toBeHidden();
		}
	}
});

test("films : actions de la liste, téléchargement et fiches", async ({ page, context, baseURL }, testInfo) => {
	const title = "Wallace et Gromit – Le Mystère du lapin-garou et la grande aventure du village";
	const mobile = testInfo.project.name === "mobile";
	const activate = (locator) => mobile ? locator.tap() : locator.click();
	if (mobile) { await page.setViewportSize({ ...page.viewportSize(), width: 320 }); }
	const downloads = [];
	page.on("download", download => downloads.push(download.url()));
	await page.route("**/api/movies?*", async (route) => {
		const response = await route.fetch();
		const body = await response.json();
		const movie = body.movies.find(movie => movie._id === "72545");
		if (movie) { movie.title = title; }
		await route.fulfill({ response, json: body });
	});
	await page.goto("/");
	const row = page.getByRole("listitem").filter({ hasText: title });
	const toggle = row.getByRole("button", { name: `Actions pour ${title}` });
	const actions = page.getByRole("group", { name: `Actions pour ${title}` });
	const download = actions.getByRole("button", { name: "Télécharger", exact: true });
	const streaming = actions.getByRole("button", { name: "Regarder en streaming", exact: true });
	const tmdb = actions.getByRole("button", { name: "TMDB", exact: true });
	const search = page.getByRole("textbox", { name: "Rechercher...", exact: true });
	const titleElement = row.getByText(title, { exact: true });
	await expect(titleElement).toBeVisible();
	let detailRequests = 0;
	await page.route("**/api/movies/*/details", route => {
		detailRequests++;
		return route.fulfill({ json: { title: null, year: null, runtime_minutes: null, genres: [], poster_url: null, synopsis: null } });
	});

	if (!mobile) {
		await expect(actions).toBeVisible();
		await expect(toggle).toHaveCount(0);
		const list = page.locator(".movie-list");
		await list.evaluate(element => { element.style.width = "599px"; });
		await expect(toggle).toBeVisible();
		await expect(actions).toHaveCount(0);
		await expect(toggle).toHaveAttribute("aria-keyshortcuts", "Alt+ArrowDown");
		await expectShortcutTooltip(toggle, "Actions · Alt + ↓");
		await page.keyboard.press("Enter");
		await expect(download).toBeFocused();
		await page.keyboard.press("Tab");
		await expect(streaming).toBeFocused();
		await page.keyboard.press("Tab");
		await expect(tmdb).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(toggle).toHaveAttribute("aria-expanded", "false");
		await expect(search).toBeFocused();
		await page.keyboard.press("ArrowDown");
		await expect(page.getByRole("button", { name: "Film de test 02", exact: true })).toHaveAttribute("aria-current", "true");
		await page.keyboard.press("Alt+ArrowDown");
		const secondActions = page.getByRole("group", { name: "Actions pour Film de test 02", exact: true });
		await expect(secondActions.getByRole("button", { name: "Télécharger", exact: true })).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(secondActions).toBeHidden();
		await expect(search).toBeFocused();
		await page.keyboard.press("ArrowUp");
		await expect(row.getByRole("button", { name: title, exact: true })).toHaveAttribute("aria-current", "true");
		await activate(toggle);
		await expect(actions).toBeVisible();
		await list.evaluate(element => { element.style.width = "600px"; });
		await expect(row.getByRole("group")).toBeVisible();
		await expect(page.locator(".movie-list-actions-popover")).toHaveCount(0);
	} else {
		await expect(toggle).toHaveAttribute("aria-expanded", "false");
		await expect(actions).toHaveCount(0);
		await expect(titleElement).toHaveCSS("text-overflow", "ellipsis");
		expect(await titleElement.evaluate(element => element.scrollWidth)).toBeGreaterThan(
			await titleElement.evaluate(element => element.clientWidth),
		);
		const shortRow = page.getByRole("listitem").filter({ hasText: "Film de test 02" });
		expect((await row.boundingBox()).height).toBeCloseTo((await shortRow.boundingBox()).height, 2);
		await activate(toggle);
		await expect(actions).toBeVisible();
		expect((await actions.boundingBox()).y).toBeGreaterThan((await toggle.boundingBox()).y + (await toggle.boundingBox()).height);
		await expect.poll(() => actions.locator(":scope > :is(a, button)").evaluateAll(buttons => {
			const boxes = buttons.map(button => button.getBoundingClientRect());
			const menu = buttons[0].closest(".movie-list-actions-popover").getBoundingClientRect();
			return boxes.every(box => box.top === boxes[0].top && box.left >= menu.left && box.right <= menu.right);
		})).toBe(true);
		await activate(titleElement);
		await expect(page.getByRole("region", { name: title, exact: true })).toBeVisible();
		await activate(page.getByRole("button", { name: "Fermer la fiche" }));
		await expect(toggle).toHaveAttribute("aria-expanded", "false");
		await activate(toggle);
	}

	await expect(streaming).toBeEnabled();
	await expect(download).toHaveAttribute("aria-keyshortcuts", "Control+Enter");
	await expect(streaming).toHaveAttribute("aria-keyshortcuts", "Alt+Enter");
	await expect(download.locator(".v-icon")).toBeVisible();
	await expect(streaming.locator(".v-icon")).toBeVisible();
	expect(await actions.locator(":scope > :is(button, [role='separator'])").evaluateAll(elements =>
		elements.map(element => element.getAttribute("aria-label") ?? element.getAttribute("role"))))
		.toEqual(["Télécharger", "Regarder en streaming", "separator", "TMDB", "AlloCiné", "IMDb"]);
	expect(downloads).toEqual([]);
	const downloading = page.waitForEvent("download");
	await activate(download);
	expect((await downloading).suggestedFilename()).toBe("Film de test 01.avi");
	expect(downloads).toEqual([`${baseURL}/api/movies/72545/download`]);
	if (mobile) { await expect(toggle).toHaveAttribute("aria-expanded", "false"); }
	await expect(search).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(page.getByRole("button", { name: "Film de test 02", exact: true })).toHaveAttribute("aria-current", "true");
	await expect(search).toBeFocused();

	for (const [label, url, target] of [
		["TMDB", "https://www.themoviedb.org/movie/72545?language=fr", "themoviedb"],
		["AlloCiné", "https://www.allocine.fr/film/fichefilm_gen_cfilm=144687.html", "allocine"],
		["IMDb", "https://www.imdb.com/title/tt1397514", "imdb"],
	]) {
		await context.route(requestUrl => requestUrl.href === url, route => route.fulfill({ body: label }));
		if (mobile) { await activate(toggle); }
		const opening = page.waitForEvent("popup");
		await activate(actions.getByRole("button", { name: label, exact: true }));
		const popup = await opening;
		await expect(popup).toHaveURL(url);
		expect(await popup.evaluate(() => window.name)).toBe(target);
		await popup.close();
		if (mobile) { await expect(toggle).toHaveAttribute("aria-expanded", "false"); }
	}
	if (!mobile) {
		const opening = page.waitForEvent("popup");
		await tmdb.click({ button: "middle" });
		const popup = await opening;
		await expect(popup).toHaveURL("https://www.themoviedb.org/movie/72545?language=fr");
		expect(await popup.evaluate(() => window.name)).toBe("");
		await popup.close();
	}
	expect(detailRequests).toBe(mobile ? 1 : 0);
	await expect(page.locator("#movie-detail")).toHaveCount(0);
});

test("fiche film : clavier, sélection et retour à la recherche au même endroit", async ({ page }, testInfo) => {
	const mobile = testInfo.project.name === "mobile";
	await page.setViewportSize({ ...page.viewportSize(), height: 420 });
	await page.route("**/api/movies/*/details", route => route.fulfill({
		status: 503, json: { status: 503, code: "tmdb_not_configured", error_description: "TMDB non configuré" },
	}));
	await page.goto("/#/movies");
	const search = page.getByRole("textbox", { name: "Rechercher...", exact: true });
	const filtered = page.waitForResponse(response => new URL(response.url()).searchParams.get("search") === "Film de test 1");
	await search.fill("Film de test 1");
	await filtered;
	const rows = page.locator(".movie-list-item");
	const list = page.locator(".movie-list .infinite-list");
	await expect(rows).toHaveCount(6);
	await list.evaluate(element => { element.scrollTop = 90; });
	const scrollTop = await list.evaluate(element => element.scrollTop);
	expect(scrollTop).toBeGreaterThan(0);
	const opener = page.getByRole("button", { name: "Film de test 12", exact: true });
	await expect(opener).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
	await expect(opener).toHaveCSS("border-top-width", "0px");
	await expect(opener).toHaveCSS("border-right-width", "0px");
	await expect(opener).toHaveCSS("border-bottom-width", "0px");
	await expect(search).toBeFocused();
	await search.evaluate(input => {
		input.addEventListener("blur", () => { input.dataset.lostFocus = "true"; }, { once: true });
	});
	await opener.click();

	const detail = page.getByRole("region", { name: "Film de test 12", exact: true });
	const heading = detail.getByRole("heading", { name: "Film de test 12" });
	await expect(mobile ? heading : search).toBeFocused();
	await expect(detail.getByRole("status")).toHaveText("L’accès à TMDB n’est pas configuré.");
	await expect(detail).toContainText("Film de test 12.avi");
	if (mobile) {
		await expect(list).toBeHidden();
		await expect(search).toBeHidden();
		const listBox = await page.locator(".movie-list").boundingBox();
		expect((await detail.boundingBox()).width).toBe(listBox.width);
	} else {
		await expect(search).not.toHaveAttribute("data-lost-focus", "true");
		await heading.focus();
		await opener.click();
		await expect(search).toBeFocused();
		await expect(opener).toHaveAttribute("aria-expanded", "true");
		await expect(opener).toHaveCSS("border-left-color", "rgb(139, 69, 19)");
		await expect(page.locator(".movie-list-item-selected")).toContainText("Film de test 12");
		await expect(list).toBeVisible();
		const listBox = await list.boundingBox();
		expect((await detail.boundingBox()).x).toBeGreaterThanOrEqual(listBox.x + listBox.width);
	}

	await heading.focus();
	await page.keyboard.press("Tab");
	await expect(detail.getByRole("button", { name: "Télécharger" })).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(detail.getByRole("button", { name: "Regarder en streaming" })).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(detail.getByRole("button", { name: "Fermer la fiche" })).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(search).toBeFocused();
	await expect(opener).toHaveAttribute("aria-expanded", "false");
	await expect(detail).toHaveCount(0);
	await expect(search).toHaveValue("Film de test 1");
	expect(await list.evaluate(element => element.scrollTop)).toBe(scrollTop);
});

test("films : flèches Haut et Bas avec la fiche fermée et ouverte", async ({ page }, testInfo) => {
	await page.goto("/#/movies");
	await page.getByRole("button", { name: "Tout charger", exact: true }).click();
	const button = index => page.locator(".movie-list-panel").getByRole("button", { name: `Film de test ${index}`, exact: true });
	const detail = page.locator("#movie-detail");
	const selected = page.locator(".movie-list-item-selected");
	const search = page.getByRole("textbox", { name: "Rechercher...", exact: true });
	const mobile = testInfo.project.name === "mobile";

	// Les films 17 et 18 sont de part et d'autre d'un en-tête de date.
	await expect(page.locator(".movie-list .list-subheader")).toHaveCount(2);
	// Les flèches seules sont interceptées même aux limites de la liste.
	const nativeKey = (target, key, options = {}) => target.evaluate((element, init) =>
		element.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })),
	{ key, ...options });
	expect(await nativeKey(button("01"), "ArrowUp")).toBe(false);
	expect(await nativeKey(button("01"), "ArrowDown", { repeat: true })).toBe(false);
	await expect(selected).toContainText("Film de test 02");
	expect(await nativeKey(button("02"), "ArrowUp", { repeat: true })).toBe(false);
	await expect(selected).toContainText("Film de test 01");
	expect(await nativeKey(button(17), "ArrowDown", { shiftKey: true })).toBe(true);
	expect(await search.evaluate(input => input.dispatchEvent(new KeyboardEvent("keydown", {
		key: "ArrowDown", bubbles: true, cancelable: true, isComposing: true,
	})))).toBe(true);
	await expect(selected).toContainText("Film de test 01");

	async function selectAndClose(index, boundaryKey) {
		await button(index).click();
		await expect(detail).toBeVisible();
		if (boundaryKey) {
			expect(await nativeKey(detail, boundaryKey)).toBe(false);
			expect(await nativeKey(detail, "PageDown")).toBe(true);
			expect(await nativeKey(detail, "PageUp")).toBe(true);
		}
		await page.keyboard.press("Escape");
		await expect(detail).toHaveCount(0);
		await expect(button(index)).toHaveAttribute("aria-current", "true");
	}
	await selectAndClose("01", "ArrowUp");
	await selectAndClose(24, "ArrowDown");
	expect(await nativeKey(button(24), "ArrowDown")).toBe(false);
	await expect(selected).toContainText("Film de test 24");

	// Le focus sur une autre ligne ne déplace pas le point de départ des flèches.
	await selectAndClose(18);
	await button(16).focus();
	await page.keyboard.press("ArrowUp");
	await expect(selected).toContainText("Film de test 17");
	await expect(search).toBeFocused();
	await button(16).focus();
	await page.keyboard.press("ArrowDown");
	await expect(search).toBeFocused();
	await expect(button(18)).toHaveAttribute("aria-expanded", "false");
	await expect(selected).toContainText("Film de test 18");
	await expect(detail).toHaveCount(0);
	await page.keyboard.press("ArrowUp");
	await expect(search).toBeFocused();
	await expect(selected).toContainText("Film de test 17");
	await expect(detail).toHaveCount(0);

	async function showDetails(key, index) {
		const response = page.waitForResponse(item => new URL(item.url()).pathname === `/api/movies/${72544 + index}/details`);
		await page.keyboard.press(key);
		expect((await response).status()).toBe(503);
		const heading = detail.getByRole("heading", { name: `Film de test ${index}`, exact: true });
		await expect(mobile ? heading : search).toBeFocused();
		await expect(heading).toHaveCSS("outline-style", "none");
		await expect(detail).toContainText(`Film de test ${index}.avi`);
		await expect(detail.getByRole("status")).toHaveText("L’accès à TMDB n’est pas configuré.");
		await expect(selected).toContainText(`Film de test ${index}`);
	}
	await showDetails("Enter", 17);
	if (mobile) {
		await expect(search).toBeHidden();
		// Reproduit la perte du focus quand le clavier se ferme sur mobile.
		await detail.getByRole("heading", { name: "Film de test 17", exact: true }).evaluate(heading => heading.blur());
		await expect(page.locator("body")).toBeFocused();
	}
	await showDetails("ArrowDown", 18);
	await detail.getByRole("button", { name: "Regarder en streaming" }).click();
	const player = page.getByRole("dialog", { name: "Film de test 18", exact: true });
	await player.getByRole("button", { name: "Fermer", exact: true }).click();
	const title = mobile
		? detail.getByRole("heading", { name: "Film de test 18", exact: true })
		: search;
	await expect(title).toBeFocused();
	await showDetails("ArrowDown", 19);
	const downloading = page.waitForEvent("download");
	await detail.getByRole("button", { name: "Télécharger", exact: true }).click();
	expect((await downloading).suggestedFilename()).toBe("Film de test 19.avi");
	const focusAfterDownload = mobile
		? detail.getByRole("heading", { name: "Film de test 19", exact: true })
		: search;
	await expect(focusAfterDownload).toBeFocused();
	await showDetails("ArrowUp", 18);
	await detail.getByRole("status").click();
	if (!mobile) { await expect(search).toBeFocused(); }
	await showDetails("ArrowUp", 17);
	await detail.getByRole("status").click();
	await showDetails("ArrowDown", 18);
	await page.keyboard.press("Escape");
	await expect(detail).toHaveCount(0);
	await expect(search).toBeFocused();
	await expect(button(18)).toHaveAttribute("aria-expanded", "false");
});

// Sur mobile, la recherche est masquée quand la fiche est ouverte.
test("films : la recherche conserve la fiche ouverte sur le premier résultat restant", coverage(false), async ({ page }) => {
	await page.goto("/#/movies");
	const search = page.getByRole("textbox", { name: "Rechercher...", exact: true });
	const detail = page.locator("#movie-detail");
	await expect(page.getByRole("button", { name: "Film de test 01", exact: true })).toHaveAttribute("aria-current", "true");
	await expect(search).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(detail.getByRole("heading", { name: "Film de test 01", exact: true })).toBeVisible();
	await expect(search).toBeFocused();

	await search.fill("Film de test 18");
	const result = page.getByRole("button", { name: "Film de test 18", exact: true });
	await expect(result).toHaveAttribute("aria-current", "true");
	await expect(result).toHaveAttribute("aria-expanded", "true");
	await expect(detail.getByRole("heading", { name: "Film de test 18", exact: true })).toBeVisible();
	await expect(search).toBeFocused();

	await search.fill("Introuvable");
	await expect(page.getByText("Aucun film", { exact: true })).toBeVisible();
	await expect(detail).toHaveCount(0);
	await expect(search).toBeFocused();
});

test("films : la flèche Bas charge la page suivante de la recherche", async ({ page }, testInfo) => {
	await page.setViewportSize({ ...page.viewportSize(), height: 400 });
	const search = "Film de test 1";
	const pages = [];
	let releaseResponse;
	const pending = new Promise(resolve => { releaseResponse = resolve; });
	let releaseDetailResponse;
	const pendingDetailPage = new Promise(resolve => { releaseDetailResponse = resolve; });
	await page.route(url => url.pathname === "/api/movies" && url.searchParams.get("search") === search, async route => {
		const requestedPage = Number(new URL(route.request().url()).searchParams.get("page"));
		pages.push(requestedPage);
		if (requestedPage === 3) { await pending; }
		if (requestedPage === 4) { await pendingDetailPage; }
		await route.continue();
	});
	await page.goto("/#/movies");
	const searchInput = page.getByRole("textbox", { name: "Rechercher...", exact: true });
	await searchInput.fill(search);
	const button = index => page.getByRole("button", { name: `Film de test ${index}`, exact: true });
	const detail = page.locator("#movie-detail");
	const list = page.locator(".movie-list .infinite-list");
	const listLoading = list.getByRole("status", { name: "Chargement en cours", exact: true });
	const detailLoading = page.getByRole("status").filter({ hasText: "Chargement des films suivants…" });
	await expect(button(14)).toBeAttached();
	await expect(searchInput).toBeFocused();
	await expect(button("01")).toHaveAttribute("aria-current", "true");
	for (const index of [10, 11, 12, 13, 14]) {
		await page.keyboard.press("ArrowDown");
		await expect(button(index)).toHaveAttribute("aria-current", "true");
	}
	expect(pages).toEqual([1, 2]);
	try {
		const scrollTop = await list.evaluate(element => element.scrollTop);
		await page.keyboard.press("ArrowDown");
		await expect.poll(() => pages.slice()).toEqual([1, 2, 3]);
		await expect(listLoading).toBeInViewport({ ratio: 1 });
		expect(await list.evaluate(element => element.scrollTop)).toBe(scrollTop);
		await expect(detailLoading).toHaveCount(0);
		await page.keyboard.press("ArrowDown");
		await expect(searchInput).toBeFocused();
		await expect(button(15)).toHaveCount(0);
	} finally {
		releaseResponse();
	}
	await expect(listLoading).toHaveCount(0);
	await expect(searchInput).toBeFocused();
	await expect(button(15)).toHaveAttribute("aria-current", "true");
	await expect(list.locator(".infinite-list-transition-enter-active")).toHaveCount(0);
	await expect(button(15)).toBeInViewport();

	async function expectDetail(index) {
		const heading = detail.getByRole("heading", { name: `Film de test ${index}`, exact: true });
		await expect(heading).toBeVisible();
		await expect(testInfo.project.name === "mobile" ? heading : searchInput).toBeFocused();
	}
	// La page 3 finit au film 17. La page 4 contient les films 18, 19 et 21.
	await button(17).evaluate(button => button.focus({ preventScroll: true }));
	await page.keyboard.press("Enter");
	await expectDetail(17);
	const detailPosition = await detail.boundingBox();
	const mobile = testInfo.project.name === "mobile";
	try {
		await page.keyboard.press("ArrowDown");
		await expect.poll(() => pages.slice()).toEqual([1, 2, 3, 4]);
		await expect(detailLoading).toBeInViewport();
		await expect(page.locator(".movie-list .movie-detail")).toHaveCount(1);
		await expect(detail).toBeInViewport();
		expect(await detail.boundingBox()).toEqual(detailPosition);
		if (mobile) { await expect(searchInput).toBeHidden(); }
		await expectDetail(17);
	} finally {
		releaseDetailResponse();
	}
	await expect(detailLoading).toHaveCount(0);
	await expectDetail(18);
	await page.keyboard.press("ArrowDown");
	await expectDetail(19);
	await page.keyboard.press("ArrowDown");
	await expectDetail(21);
	await page.keyboard.press("ArrowDown");
	await expectDetail(21);
	expect(pages).toEqual([1, 2, 3, 4]);
});

test("fiche film : balayage tactile vers le film suivant et le précédent", async ({ page, context }) => {
	const session = await context.newCDPSession(page);
	await session.send("Emulation.setTouchEmulationEnabled", { enabled: true });
	// La première page se termine juste avant le changement de date.
	const pages = [];
	await page.route(url => url.pathname === "/api/movies", route => {
		const url = new URL(route.request().url());
		pages.push(Number(url.searchParams.get("page")));
		url.searchParams.set("page_size", "17");
		return route.continue({ url: url.href });
	});
	await page.goto("/#/movies");
	const button = page.getByRole("button", { name: "Film de test 17", exact: true });
	// Ouvrir sans faire défiler la liste, pour ne pas déclencher le chargement automatique.
	await button.evaluate(element => element.click());

	const detail = page.locator("#movie-detail");
	const heading = detail.getByRole("heading", { level: 2 });
	const selected = page.locator(".movie-list-item-selected");
	await expect(detail).toContainText("Film de test 17.avi");
	const { x, y, width } = await detail.boundingBox();

	async function swipe(dx, dy) {
		const start = { x: x + width / 2, y: y + 130 };
		await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
		for (const step of [0.25, 0.5, 0.75, 1]) {
			const point = { x: start.x + dx * step, y: start.y + dy * step };
			await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
		}
		await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
	}

	await swipe(10, -85);
	await expect(heading).toHaveText("Film de test 17");

	expect(pages).toEqual([1]);
	await swipe(-115, 8);
	await expect(heading).toHaveText("Film de test 18");
	await expect(detail).toContainText("Film de test 18.avi");
	await expect(selected).toContainText("Film de test 18");
	expect(pages).toEqual([1, 2]);

	await swipe(115, -8);
	await expect(heading).toHaveText("Film de test 17");
	await expect(detail).toContainText("Film de test 17.avi");
	await expect(selected).toContainText("Film de test 17");
	await detail.getByRole("button", { name: "Fermer la fiche" }).click();
	await expect(detail).toHaveCount(0);
	await expect(button).toHaveAttribute("aria-current", "true");
});

for (const scenario of ["fermeture", "changement de film", "fermeture après Réessayer"]) {
	test(`fiche film : annulation des requêtes en cours — ${scenario}`, async ({ page }) => {
		const retry = scenario === "fermeture après Réessayer";
		const details = "/api/movies/72545/details";
		const statistics = "/api/statistics/movies/72545";
		const pending = retry ? [details] : [details, statistics];
		const requests = [];
		// Retenir les réponses jusqu'à l'annulation par la fiche.
		for (const path of pending) {
			await page.route(`**${path}`, () => { requests.push(path); });
		}
		if (retry) {
			await page.route(`**${details}`, route => route.fulfill({
				status: 504, json: { code: "tmdb_timeout" },
			}), { times: 1 });
		}
		await page.route("**/api/movies/72546/details", route => route.fulfill({ json: { title: "Deuxième film", genres: [] } }));
		await page.route("**/api/statistics/movies/72546", route => route.fulfill({ json: { downloads: 7, viewings: 3 } }));
		await page.goto("/#/movies");
		// Observer le rejet de fetch même si Playwright retient encore la réponse.
		const aborted = await page.evaluateHandle(() => {
			const paths = [];
			const originalFetch = window.fetch;
			window.fetch = async (url, options) => {
				try { return await originalFetch(url, options); }
				catch (error) {
					if (error.name === "AbortError") { paths.push(new URL(url).pathname); }
					throw error;
				}
			};
			return paths;
		});
		const detail = page.locator("#movie-detail");
		await page.getByRole("button", { name: "Film de test 01", exact: true }).click();
		if (retry) {
			await expect(detail.getByRole("group", { name: "Statistiques du film" })).toBeVisible();
			await detail.getByRole("button", { name: "Réessayer" }).click();
		}
		await expect.poll(() => requests.toSorted()).toEqual(pending);
		if (scenario === "changement de film") {
			await detail.getByRole("heading", { name: "Film de test 01" }).press("ArrowDown");
			await expect(detail.getByRole("heading", { name: "Deuxième film" })).toBeVisible();
			await expect(detail.getByRole("button", { name: "Téléchargements · 7" })).toBeVisible();
		} else {
			await detail.getByRole("button", { name: "Fermer la fiche" }).click();
			await expect(detail).toHaveCount(0);
		}
		await expect.poll(async () => (await aborted.jsonValue()).sort()).toEqual(pending);
	});
}

test("fiche film : dialogue pour les erreurs du catalogue et des statistiques, message local pour TMDB", async ({ page }) => {
	await page.route("**/api/movies/72545/details", route => route.fulfill({
		status: 404, json: { code: "movie_not_found" },
	}));
	await page.route("**/api/movies/72546/details", route => route.fulfill({
		status: 404, json: { code: "tmdb_movie_not_found" },
	}));
	await page.route("**/api/statistics/movies/72546", route => route.fulfill({
		status: 503, json: { error_description: "Statistiques indisponibles" },
	}));
	await page.route("**/api/movies/72547/details", route => route.abort("failed"));
	await page.goto("/#/movies");
	const detail = page.locator("#movie-detail");
	const dialog = page.getByRole("dialog", { name: "ERREUR", exact: true });
	for (const [title, message] of [
		["Film de test 01", "Ce film est introuvable dans le catalogue."],
		["Film de test 02", "Impossible de récupérer les statistiques du film"],
		["Film de test 03", "Impossible de récupérer les informations du film"],
	]) {
		await page.getByRole("button", { name: title, exact: true }).click();
		await expect(dialog).toContainText(message);
		if (title === "Film de test 02") { await expect(dialog).toContainText("Statistiques indisponibles"); }
		await dialog.getByRole("button", { name: "OK" }).click();
		await expect(dialog).toHaveCount(0);
		if (title === "Film de test 02") {
			await expect(detail.getByRole("status")).toHaveText("Ce film est introuvable sur TMDB.");
		} else {
			await expect(detail.getByRole("status")).toHaveCount(0);
			await expect(detail.getByRole("group", { name: "Statistiques du film" })).toBeVisible();
		}
		await detail.getByRole("button", { name: "Fermer la fiche" }).click();
	}
});

test("fiche film : disposition, repli, nouvelle tentative et actions du panneau", async ({ page }, testInfo) => {
	if (testInfo.project.name === "mobile") { await page.setViewportSize({ width: 320, height: 844 }); }
	const baseDetails = {
		title: null, year: 2023, french_release: null, us_certification: null,
		runtime_minutes: null, genres: [], poster_url: null, synopsis: null,
	};
	const poster = "https://image.tmdb.org/t/p/w500/fixture.jpg";
	let releaseResponse;
	const pending = new Promise(resolve => { releaseResponse = resolve; });
	let detailsRequests = 0;
	await page.route("**/api/movies/72566/details", async route => {
		detailsRequests++;
		if (detailsRequests === 1) {
			await pending;
			await route.fulfill({ status: 504, json: { status: 504, code: "tmdb_timeout", error_description: "Délai dépassé" } });
		} else if (detailsRequests === 2) {
			await route.fulfill({ json: baseDetails });
		} else if (detailsRequests === 3) {
			await route.fulfill({ json: {
				...baseDetails, title: "Les Veilleurs de brume", runtime_minutes: 102,
				original_title: "The Mist Watchers", origin_country: ["CA", "GB", "US"],
				french_release: { date: "2026-12-16", mode: "theatrical", certification: "12" },
				genres: ["Aventure", "Mystère"], poster_url: poster,
				vote_average: 7.82, vote_count: 1284,
				synopsis: "Une cartographe revient dans sa vallée natale après la disparition du gardien d’un ancien phare. "
					+ "Dans la brume, des signaux qu’elle seule reconnaît la guident vers une station oubliée. "
					+ "Elle y découvre des cartes annotées par son père, qui signalent des passages effacés des relevés officiels. "
					+ "Avec l’aide d’une ancienne ouvrière du phare, elle suit ces itinéraires et comprend que les habitants se servent des signaux pour rejoindre les hameaux isolés en hiver. "
					+ "Quand une tempête coupe la route principale, les deux femmes doivent rallumer le feu avant la nuit pour guider les secours.",
			} });
		} else if (detailsRequests === 4) {
			await route.fulfill({ json: {
				...baseDetails, french_release: { date: "2026-12-16", mode: "theatrical", certification: null },
				original_title: "FILM\u00a0DE  test22", origin_country: ["CA"],
				vote_average: 0, vote_count: 0,
			} });
		} else {
			await route.fulfill({ json: { ...baseDetails, year: null } });
		}
	});
	await page.route(poster, route => route.fulfill({
		contentType: "image/svg+xml",
		body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="150"><rect width="100" height="150"/></svg>',
	}));
	await page.route("**/api/statistics/movies/72566", route => route.fulfill({ json: { downloads: 24, viewings: 17 } }));
	await page.route("**/api/movies/72566/viewing", route => route.fulfill({ status: 204 }));
	await page.goto("/#/movies");
	await page.getByRole("textbox", { name: "Rechercher...", exact: true }).fill("Film de test 22");
	const opener = page.getByRole("button", { name: "Film de test 22", exact: true });
	await opener.click();
	const detail = page.locator("#movie-detail");
	const statistics = detail.getByRole("group", { name: "Statistiques du film" });
	const downloadCounter = statistics.getByRole("button", { name: "Téléchargements · 24" });
	const viewingCounter = statistics.getByRole("button", { name: "Visionnages · 17" });
	try {
		await expect(detail.getByRole("status")).toHaveText("Chargement des informations TMDB…");
		await expect(detail.getByRole("heading", { name: "Film de test 22" })).toBeVisible();
		for (const counter of [downloadCounter, viewingCounter]) {
			await expect(counter).toBeVisible();
			await expect(counter).toHaveCSS("border-top-width", "0px");
		}
	} finally {
		releaseResponse();
	}
	await expect(detail.getByRole("status")).toHaveText("Les informations TMDB sont temporairement indisponibles.");
	await expect(statistics).toBeVisible();
	await detail.getByRole("button", { name: "Réessayer" }).click();
	await expect(detail.locator(".movie-detail-facts")).toHaveText("2023");
	const certification = detail.locator(".movie-detail-certification");
	const rating = detail.getByRole("group", { name: "Note moyenne TMDB" });
	const originalTitle = detail.locator(".movie-detail-original-title");
	const origin = detail.locator(".movie-detail-origin");
	await expect(certification).toHaveCount(0);
	await expect(originalTitle).toHaveCount(0);
	await expect(statistics).toBeVisible();
	const rightGap = await statistics.evaluate(element =>
		element.parentElement.getBoundingClientRect().right - element.getBoundingClientRect().right);
	expect(rightGap).toBeGreaterThanOrEqual(0);
	expect(rightGap).toBeLessThanOrEqual(12);
	await expect(origin).toHaveCount(0);
	await expect(rating).toHaveCount(0);
	await expect(detail).toContainText("Affiche indisponible");
	await expect(detail).toContainText("Synopsis indisponible.");
	await expect(detail.getByRole("list", { name: "Genres" })).toHaveCount(0);
	await detail.getByRole("button", { name: "Fermer la fiche" }).click();
	await opener.click();
	const heading = detail.getByRole("heading", { name: "Les Veilleurs de brume" });
	const facts = detail.getByText("16 décembre 2026 · En salle · 1 h 42", { exact: true });
	const genres = detail.getByRole("list", { name: "Genres" });
	const synopsis = detail.getByRole("region", { name: "Synopsis" });
	await expect(heading).toBeVisible();
	await expect(facts).toBeVisible();
	await expect(certification).toBeVisible();
	await expect(certification).toHaveText("Interdit aux −12 ans");
	await expect(certification.getByRole("button")).toHaveCount(0);
	await expect(originalTitle).toHaveText("Titre original · The Mist Watchers");
	await expect(origin).toHaveText("Pays d’origine · Canada, Royaume-Uni et États-Unis");
	await expect(synopsis).toContainText("Une cartographe revient dans sa vallée natale");
	await expect(genres.getByRole("listitem")).toHaveText(["Aventure", "Mystère"]);
	const image = detail.getByRole("img", { name: "Affiche du film « Les Veilleurs de brume »" });
	await expect.poll(() => image.evaluate(img => img.naturalWidth)).toBe(100);
	await expect(detail.getByRole("button", { name: "TMDB", exact: true })).toHaveCount(0);
	await expect(rating.getByText("7,8 / 10", { exact: true })).toBeVisible();
	const votes = rating.getByText("1 284 votes", { exact: true });
	await expect(votes).toBeVisible();
	await expect(rating.getByRole("button")).toHaveCount(0);
	const gauge = rating.locator(".movie-detail-rating-gauge");
	const segments = gauge.locator("span");
	expect(await segments.evaluateAll(items => items.map(item => item.style.getPropertyValue("--movie-detail-rating-fill"))))
		.toEqual(["100%", "100%", "100%", "100%", "100%", "100%", "100%", "80%", "0%", "0%"]);

	const paragraph = synopsis.locator("p");
	await expect(paragraph).toHaveCSS("text-align", "justify");
	await expect(statistics).toBeVisible();
	const [titleBox, originalBox, statisticsBox, posterBox, factsBox, certificationBox, originBox, genresBox, synopsisBox, lines] = await Promise.all([
		heading.boundingBox(), originalTitle.boundingBox(), statistics.boundingBox(), detail.locator(".movie-detail-poster").boundingBox(),
		facts.boundingBox(), certification.boundingBox(), origin.boundingBox(),
		genres.boundingBox(), synopsis.boundingBox(),
		paragraph.evaluate(element => {
			const range = document.createRange();
			range.selectNodeContents(element);
			return Array.from(range.getClientRects(), line => ({ top: line.top, right: line.right }));
		}),
	]);
	expect(originalBox.x).toBe(titleBox.x);
	expect(originalBox.y).toBeGreaterThan(titleBox.y + titleBox.height);
	expect(statisticsBox.x).toBeGreaterThan(originalBox.x + originalBox.width);
	expect(Math.abs(statisticsBox.y + statisticsBox.height / 2 - originalBox.y - originalBox.height / 2)).toBeLessThan(3);
	expect(posterBox.y).toBeGreaterThan(originalBox.y + originalBox.height);
	const [gaugeBox, votesBox] = await Promise.all([gauge.boundingBox(), votes.boundingBox()]);
	const posterCenter = posterBox.x + posterBox.width / 2;
	expect(gaugeBox.x + gaugeBox.width / 2).toBeCloseTo(posterCenter, 0);
	expect(votesBox.x + votesBox.width / 2).toBeCloseTo(posterCenter, 0);
	expect(gaugeBox.y + gaugeBox.height).toBeLessThan(votesBox.y);
	expect(votesBox.y + votesBox.height).toBeLessThan(posterBox.y);
	expect(factsBox.x).toBe(titleBox.x);
	expect(genresBox.x).toBe(factsBox.x);
	expect(certificationBox.y).toBeGreaterThanOrEqual(factsBox.y + factsBox.height);
	expect(originBox.x).toBe(factsBox.x);
	expect(originBox.y).toBeGreaterThanOrEqual(certificationBox.y + certificationBox.height);
	expect(genresBox.y).toBeGreaterThanOrEqual(originBox.y + originBox.height);
	expect(synopsisBox.y).toBeGreaterThan(genresBox.y + genresBox.height);
	expect(synopsisBox.x).toBe(factsBox.x);
	const posterBottom = posterBox.y + posterBox.height;
	const besidePoster = lines.filter(line => line.top < posterBottom);
	if (testInfo.project.name === "desktop") { expect(besidePoster.length).toBeGreaterThan(0); }
	expect(besidePoster.every(line => line.right < posterBox.x)).toBe(true);
	expect(lines.some(line => line.top >= posterBottom && line.right > posterBox.x)).toBe(true);

	const downloading = page.waitForEvent("download");
	await detail.getByRole("button", { name: "Télécharger" }).click();
	expect((await downloading).suggestedFilename()).toBe("Film de test 22.webm");
	const watch = detail.getByRole("button", { name: "Regarder en streaming" });
	await watch.click();
	const player = page.getByRole("dialog", { name: "Film de test 22" });
	await expect(player.locator("video")).toHaveAttribute("src", "/api/movies/72566/stream");
	await player.getByRole("button", { name: "Fermer", exact: true }).click();
	const search = page.getByRole("textbox", { name: "Rechercher...", exact: true });
	await expect(testInfo.project.name === "mobile" ? heading : search).toBeFocused();
	await expect(detail.getByRole("heading", { name: "Les Veilleurs de brume" })).toBeVisible();
	await detail.getByRole("button", { name: "Fermer la fiche" }).click();
	await opener.click();
	await expect(detail.locator(".movie-detail-facts")).toHaveText("16 décembre 2026 · En salle");
	await expect(certification).toHaveCount(0);
	await expect(originalTitle).toHaveCount(0);
	await expect(origin).toHaveText("Pays d’origine · Canada");
	await expect(rating).toHaveCount(0);
	await detail.getByRole("button", { name: "Fermer la fiche" }).click();
	await opener.click();
	await expect(detail.getByRole("region", { name: "Synopsis" })).toBeVisible();
	await expect(detail.locator(".movie-detail-facts")).toHaveCount(0);
	await expect(statistics).toBeVisible();
	if (testInfo.project.name === "mobile") { await downloadCounter.tap(); } else { await downloadCounter.hover(); }
	await expect(page.getByRole("tooltip").filter({ hasText: "Téléchargements" })).toBeVisible();
	expect(detailsRequests).toBe(5);
});

test("fiche film : ouvrir la bande-annonce depuis la pochette", async ({ page, context }, testInfo) => {
	const mobile = testInfo.project.name === "mobile";
	if (mobile) { await page.setViewportSize({ width: 320, height: 844 }); }
	const poster = "https://image.tmdb.org/t/p/w500/trailer-fixture.jpg";
	const youtubeUrl = "https://www.youtube.com/watch?v=Fr_Off-Test";
	const youtubePlayer = "https://www.youtube.com/embed/Fr_Off-Test?autoplay=1";
	const vimeoUrl = "https://vimeo.com/123456789";
	const vimeoPlayer = "https://player.vimeo.com/video/123456789?autoplay=1";
	let details = { title: "Les Veilleurs de brume", poster_url: poster, trailer_url: youtubeUrl, genres: [] };
	const playerRequests = [];
	await page.route(poster, route => route.fulfill({
		contentType: "image/svg+xml",
		body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="150"><rect width="100" height="150"/></svg>',
	}));
	await page.route("**/api/movies/72566/details", route => route.fulfill({ json: details }));
	await context.route(youtubeUrl, route => route.fulfill({
		contentType: "text/plain; charset=utf-8",
		body: "Bande-annonce d’exemple",
	}));
	await page.route(url => [youtubePlayer, vimeoPlayer].includes(url.href), route => {
		const playerUrl = route.request().url();
		playerRequests.push(playerUrl);
		return route.fulfill({
			contentType: "text/html; charset=utf-8",
			body: playerUrl === youtubePlayer ? "<p>Lecteur YouTube d’exemple</p>" : "<p>Lecture intégrée indisponible</p>",
		});
	});
	await page.goto("/#/movies");
	await page.getByRole("textbox", { name: "Rechercher...", exact: true }).fill("Film de test 22");
	const opener = page.getByRole("button", { name: "Film de test 22", exact: true });
	await opener.click();
	const detail = page.locator("#movie-detail");
	const close = detail.getByRole("button", { name: "Fermer la fiche" });
	const button = detail.getByRole("button", { name: "Bande-annonce en français" });
	const image = button.locator("img");
	const dialog = page.getByRole("dialog", { name: "Bande-annonce · Les Veilleurs de brume" });
	const iframe = dialog.locator("iframe");
	await expect.poll(() => image.evaluate(img => img.naturalWidth)).toBe(100);
	await expect(iframe).toHaveCount(0);
	expect(playerRequests).toEqual([]);
	const overlay = button.locator(".movie-detail-trailer");
	const caption = button.getByText("▶ Bande-annonce", { exact: true });
	if (mobile) {
		await expect(caption).toBeVisible();
		await expect(overlay).toHaveCSS("opacity", "1");
		const [ posterBox, overlayBox ] = await Promise.all([ image.boundingBox(), overlay.boundingBox() ]);
		expect(overlayBox.height).toBeLessThan(15);
		expect(Math.abs(overlayBox.y + overlayBox.height - posterBox.y - posterBox.height)).toBeLessThan(2);
	} else {
		await expect(overlay).toHaveCSS("opacity", "0");
		await image.hover();
		await expect(overlay).toHaveCSS("opacity", "1");
		await detail.getByRole("heading", { name: "Les Veilleurs de brume" }).hover();
		await expect(overlay).toHaveCSS("opacity", "0");
		const counters = detail.getByRole("group", { name: "Statistiques du film" });
		await expect(counters).toBeVisible();
		await close.focus();
		for (const label of [/^Téléchargements · /, /^Visionnages · /]) {
			await page.keyboard.press("Tab");
			await expect(counters.getByRole("button", { name: label })).toBeFocused();
		}
		await page.keyboard.press("Tab");
		await expect(button).toBeFocused();
		await expect(overlay).toHaveCSS("opacity", "1");
	}
	if (mobile) {
		await image.tap({ position: { x: 15, y: 30 } });
	} else {
		await page.keyboard.press("Enter");
	}
	await expect(dialog).toBeVisible();
	await expect(iframe).toHaveAttribute("src", youtubePlayer);
	await expect(iframe.contentFrame().getByText("Lecteur YouTube d’exemple")).toBeVisible();
	expect(playerRequests).toEqual([youtubePlayer]);
	expect(context.pages()).toEqual([page]);
	await expect.poll(async() => (await iframe.boundingBox())?.height).toBeGreaterThanOrEqual(199);
	const playerBox = await iframe.boundingBox();
	expect(playerBox.x + playerBox.width).toBeLessThanOrEqual(page.viewportSize().width);
	const youtubeFallback = dialog.getByRole("link", { name: "Ouvrir sur YouTube (nouvel onglet)" });
	await expect(youtubeFallback).toHaveAttribute("href", youtubeUrl);
	const opened = context.waitForEvent("page");
	await youtubeFallback.click();
	const popup = await opened;
	await expect(popup).toHaveURL(youtubeUrl);
	await expect(popup.getByText("Bande-annonce d’exemple")).toBeVisible();
	await popup.close();
	await dialog.getByRole("button", { name: "Fermer", exact: true }).click();
	await expect(dialog).toBeHidden();
	await expect(page.locator(".movie-detail-trailer-player")).toHaveCount(0);
	await expect(button).toBeFocused();
	await expect(detail.getByRole("heading", { name: "Les Veilleurs de brume" })).toBeVisible();

	await close.click();
	details = { ...details, poster_url: null, trailer_url: vimeoUrl };
	await opener.click();
	await expect(button.getByText("Affiche indisponible")).toBeVisible();
	await expect(caption).toBeVisible();
	await button.click();
	await expect(iframe).toHaveAttribute("src", vimeoPlayer);
	await expect(iframe.contentFrame().getByText("Lecture intégrée indisponible")).toBeVisible();
	await expect(dialog.getByRole("link", { name: "Ouvrir sur Vimeo (nouvel onglet)" })).toHaveAttribute("href", vimeoUrl);
	await dialog.getByRole("button", { name: "Fermer", exact: true }).focus();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(button).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(detail).toHaveCount(0);
	await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeFocused();
	details = { ...details, poster_url: poster, trailer_url: null };
	await opener.click();
	await expect(detail.getByRole("img", { name: "Affiche du film « Les Veilleurs de brume »" })).toBeVisible();
	await expect(button).toHaveCount(0);
});

test("fiche film : aide pour chaque classification américaine", async ({ page }, testInfo) => {
	const codes = [
		[ "G", "Tous les âges sont admis." ],
		[ "PG", "Un avis parental est conseillé." ],
		[ "PG-13", "Certains passages peuvent ne pas convenir aux moins de 13 ans." ],
		[ "R", "les moins de 17 ans doivent être accompagnés" ],
		[ "NC-17", "l’entrée est réservée aux personnes de 18 ans et plus." ],
	];
	const mobile = testInfo.project.name === "mobile";
	if (mobile) { await page.setViewportSize({ width: 320, height: 844 }); }
	let index = 0;
	await page.route("**/api/movies/72566/details", route => route.fulfill({ json: {
		title: null, year: 2023, french_release: null, us_certification: codes[index++][0],
		runtime_minutes: null, genres: [], poster_url: null, synopsis: null,
	} }));
	await page.goto("/#/movies");
	await page.getByRole("textbox", { name: "Rechercher...", exact: true }).fill("Film de test 22");
	const opener = page.getByRole("button", { name: "Film de test 22", exact: true });
	const detail = page.locator("#movie-detail");
	const trigger = detail.locator(".movie-detail-certification").getByRole("button");
	for (const [ code, explanation ] of codes) {
		await opener.click();
		await expect(trigger).toHaveText(`${code} (US)`);
		await expect(trigger).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
		await expect(trigger).toHaveCSS("border-top-width", "0px");
		const tipId = await trigger.getAttribute("aria-describedby");
		expect(tipId).toBeTruthy();
		const tip = page.locator(`[id="${tipId}"] .v-overlay__content`);
		await expect(tip).toBeHidden();
		if (mobile) {
			await trigger.tap();
		} else {
			await trigger.hover();
			await expect(tip).toContainText(explanation);
			await trigger.click();
		}
		await expect(tip).toBeVisible();
		await expect(tip).toContainText(explanation);
		if (!mobile) {
			await trigger.press("Escape");
			await expect(tip).toBeHidden();
			await trigger.press("Enter");
			await expect(tip).toBeVisible();
		}
		await detail.getByRole("button", { name: "Fermer la fiche" }).click();
		await expect(tip).toBeHidden();
	}
});

test.describe("films : lecteur vidéo", () => {
	test.use({ httpCredentials: { username: "alice", password: "test-alice" } });

	async function openPlayer(page, testInfo, title, movieId) {
		const downloadRequests = [];
		const downloads = [];
		page.on("download", download => downloads.push(download));
		page.on("request", request => {
			const { pathname } = new URL(request.url());
			if (/^\/api\/movies\/[^/]+\/download$/.test(pathname)) { downloadRequests.push(pathname); }
		});
		await page.goto("/#/movies");
		await page.getByRole("textbox", { name: "Rechercher...", exact: true }).fill(title);
		const row = page.getByRole("listitem").filter({ has: page.getByText(title, { exact: true }) });
		const mobile = testInfo.project.name === "mobile";
		const menu = row.getByRole("button", { name: `Actions pour ${title}` });
		const watch = page.getByRole("group", { name: `Actions pour ${title}` })
			.getByRole("button", { name: "Regarder en streaming", exact: true });
		if (mobile) { await menu.tap(); }
		const dialog = page.getByRole("dialog", { name: title, exact: true });
		const open = async () => {
			const stream = page.waitForResponse(response =>
				new URL(response.url()).pathname === `/api/movies/${movieId}/stream` && response.ok());
			if (mobile) {
				await watch.tap();
				await expect(menu).toHaveAttribute("aria-expanded", "false");
			} else {
				await watch.press("Enter");
			}
			await expect(dialog).toBeVisible();
			expect((await stream).request().resourceType()).toBe("media");
		};
		await open();
		return { dialog, downloadRequests, downloads, reopen: async () => {
			if (mobile) { await menu.tap(); }
			await open();
		} };
	}

	function observeViewings(page) {
		const viewings = [];
		page.on("response", response => {
			const { pathname } = new URL(response.url());
			if (pathname.endsWith("/viewing") || pathname === "/api/movies/viewing-id") {
				viewings.push({
					method: response.request().method(),
					status: response.status(),
					body: response.request().postDataJSON(),
				});
			}
		});
		return viewings;
	}

	test("préchargement et fermeture sans lecture", async ({ page }, testInfo) => {
		const viewings = observeViewings(page);
		await page.route("**/api/movies/72566/stream", async route => {
			await page.locator("video").evaluate(element => { element.autoplay = false; });
			await route.continue();
		}, { times: 1 });
		const { dialog } = await openPlayer(page, testInfo, "Film de test 22", "72566");
		await expect.poll(() => dialog.locator("video").evaluate(element => ({
			loaded: element.readyState >= element.HAVE_CURRENT_DATA,
			paused: element.paused,
			time: element.currentTime,
		}))).toEqual({ loaded: true, paused: true, time: 0 });
		await dialog.locator("video").evaluate(element => new Promise(resolve => {
			element.addEventListener("seeked", resolve, { once: true });
			element.currentTime = 8;
		}));
		await dialog.getByRole("button", { name: "Fermer", exact: true }).click();
		await expect(dialog).toBeHidden();
		expect(viewings).toEqual([]);
	});

	test("un signal par ouverture après 20 % du WebM, même avec déplacement", async ({ page }, testInfo) => {
		const viewings = observeViewings(page);
		const { dialog, downloadRequests, downloads, reopen } =
			await openPlayer(page, testInfo, "Film de test 22", "72566");
		const video = dialog.locator("video");
		await expect(video).toBeVisible();
		await expect.poll(() => video.evaluate(element => !element.paused && element.currentTime > 0)).toBe(true);
		const signal = { method: "POST", status: 204, body: {} };
		// Le WebM dure 12 s. Le premier signal nécessite au moins 2,4 s de lecture.
		await expect.poll(() => viewings, { timeout: 10000 }).toEqual([ signal ]);
		expect(await video.evaluate(element => element.played.end(0) - element.played.start(0))).toBeGreaterThanOrEqual(2.4);
		const seekTime = await video.evaluate(element => new Promise(resolve => {
			element.addEventListener("seeked", () => resolve(element.currentTime), { once: true });
			element.currentTime = 8;
		}));
		expect(seekTime).toBeCloseTo(8, 1);
		await expect.poll(() => video.evaluate(element => !element.paused && element.currentTime > 8)).toBe(true);
		await video.evaluate(async element => {
			element.pause();
			await element.play();
		});
		await expect(dialog.getByRole("alert")).toHaveCount(0);
		await page.keyboard.press("Escape");
		await expect(dialog).toBeHidden();
		await expect(page.locator("video")).toHaveCount(0);
		await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeFocused();
		expect(downloadRequests).toEqual([]);
		expect(downloads).toEqual([]);
		expect(viewings).toEqual([ signal ]);
		await reopen();
		await expect.poll(() => viewings, { timeout: 10000 }).toEqual([ signal, signal ]);
	});

	for (const [title, movieId, extension] of [
		["Film de test 23", "72567", "avi"],
		["Film de test 24", "72568", "mkv"],
	]) {
		test(`message et téléchargement de secours pour le ${extension.toUpperCase()}`, async ({ page }, testInfo) => {
			const viewings = observeViewings(page);
			const { dialog, downloadRequests, downloads } = await openPlayer(page, testInfo, title, movieId);
			await expect(dialog.getByRole("alert")).toContainText("Impossible de lire ce film");
			expect(downloadRequests).toEqual([]);
			expect(downloads).toEqual([]);
			const link = dialog.getByRole("link", { name: "Télécharger le film", exact: true });
			const downloading = page.waitForEvent("download");
			const close = dialog.getByRole("button", { name: "Fermer", exact: true });
			if (testInfo.project.name === "mobile") {
				await link.tap();
			} else {
				await link.click();
			}
			const download = await downloading;
			expect(new URL(download.url()).pathname).toBe(`/api/movies/${movieId}/download`);
			expect(download.suggestedFilename()).toBe(`${title}.${extension}`);
			expect(await download.failure()).toBeNull();
			await close.click();
			await expect(dialog).toBeHidden();
			await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeFocused();
			// Chromium peut afficher plusieurs images du MKV avant l’erreur audio.
			if (extension === "avi") { expect(viewings).toEqual([]); }
		});
	}
});

test("administration : scripts et styles différés, configuration et historique", async ({ page }) => {
	const assets = new Set();
	const usersRequests = [];
	page.on("request", request => {
		const url = new URL(request.url());
		if (/^\/assets\/.*\.(js|css)$/.test(url.pathname)) { assets.add(url.pathname); }
		if (url.pathname === "/api/users") { usersRequests.push(url); }
	});
	await page.goto("/#/movies");
	await expect(page.getByText("Film de test 01", { exact: true })).toBeVisible();
	await page.waitForLoadState("networkidle");
	const initialAssets = new Set(assets);
	const styles = [];
	await page.route("**/assets/*.css", route => { styles.push(route); });
	await page.getByRole("button", { name: "Menu", exact: true }).click();
	await page.getByRole("link", { name: "gestion des utilisateurs", exact: true }).click();
	// Une feuille créée mais préchargée dès les films ne satisferait pas ce contrat.
	await expect.poll(() => styles.length).toBeGreaterThan(0);
	await expect(page.locator(".users")).toHaveCount(0);
	expect(usersRequests).toHaveLength(0);
	await Promise.all(styles.map(route => route.continue()));
	await page.unroute("**/assets/*.css");
	await expect(page).toHaveURL(/\/users\/list$/);
	await expect(page.locator(".user-list [role=listitem]")).toHaveCount(3);
	expect(usersRequests[0].searchParams.get("page_size")).toBe("3");
	expect([...assets].some(file => file.endsWith(".js") && !initialAssets.has(file))).toBe(true);
	expect([...assets].some(file => file.endsWith(".css") && !initialAssets.has(file))).toBe(true);
	await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeFocused();
	await page.goBack();
	await expect(page.getByText("Film de test 01", { exact: true })).toBeVisible();
	const loadedAssets = [...assets].sort();
	await page.goForward();
	await expect(page.locator(".user-list [role=listitem]")).toHaveCount(3);
	expect([...assets].sort()).toEqual(loadedAssets);
});

for (const timezoneId of ["UTC", "Europe/Paris", "America/Los_Angeles", "Pacific/Auckland"]) {
	test.describe(`dates des films en ${timezoneId}`, () => {
		test.use({ timezoneId });
		test("dates sans heure françaises et regroupements", coverage(timezoneId === "Europe/Paris"), async ({ page }) => {
			const dates = ["2026-03-29", "2024-02-29", "2026-03-29", "2026-11-01", "2025-12-06"];
			await page.route("**/api/movies?**", route => route.fulfill({ json: {
				page: 1, total_pages: 1,
				movies: dates.map((date_added, index) => ({
					_id: String(index), title: `Date ${index}`, file_name: `Date ${index}.avi`, date_added, size: 1048576,
				})),
			} }));
			await page.goto("/#/movies");
			await expect(page.locator(".movie-list-item")).toHaveCount(5);
			await expect(page.locator(".movie-list .list-subheader")).toHaveText([
				"29 mars 2026", "29 février 2024", "1 novembre 2026", "6 décembre 2025",
			]);
			const march = page.getByText("29 mars 2026", { exact: true }).locator("..");
			await expect(march.getByRole("listitem")).toHaveCount(2);
			await expect(march).toContainText("Date 0");
			await expect(march).toContainText("Date 2");
		});
	});
}

for (const list of [
	{ route: "/movies", api: "movies", first: "Film de test 01", empty: "Aucun film", link: "liste des films", otherLink: "gestion des utilisateurs", otherFirst: "alice" },
	{ route: "/users/list", api: "users", first: "alice", empty: "Aucun utilisateur", link: "gestion des utilisateurs", otherLink: "liste des films", otherFirst: "Film de test 01" },
]) {
	test(`${list.api} : recherche en erreur puis reprise`, async ({ page }) => {
		await page.goto(`/#${list.route}`);
		const first = page.getByRole("listitem").getByText(list.first, { exact: true });
		await expect(first).toBeVisible();
		const search = page.getByRole("textbox", { name: "Rechercher...", exact: true });
		await page.route(url => url.pathname === `/api/${list.api}` && url.searchParams.get("search") === "indisponible",
			route => route.fulfill({ status: 503 }));
		await search.fill("indisponible");
		await page.getByRole("dialog", { name: "ERREUR", exact: true }).getByRole("button", { name: "OK" }).click();
		await expect(search).toHaveValue("indisponible");
		await expect(first).toHaveCount(0);
		await expect(page.getByText("Liste indisponible", { exact: true })).toBeVisible();
		await search.fill(list.first);
		await expect(first).toBeVisible();
		await expect(page.getByText("Liste indisponible", { exact: true })).toHaveCount(0);
	});

	test(`${list.api} : effacer la recherche avec Maj + Retour arrière`, async ({ page }) => {
		await page.goto(`/#${list.route}`);
		const search = page.getByRole("textbox", { name: "Rechercher...", exact: true });
		await search.fill(list.first + "x");
		await page.keyboard.press("Backspace");
		await expect(search).toHaveValue(list.first);
		const clear = page.getByRole("button", { name: "Effacer la recherche", exact: true });
		await expect(clear).toHaveAttribute("aria-keyshortcuts", "Shift+Backspace");
		await clear.focus();
		await expect(page.getByRole("tooltip").filter({ hasText: "Effacer la recherche · Maj + Retour arrière" })).toBeVisible();
		await search.focus();
		await page.keyboard.press("Shift+Backspace");
		await expect(search).toHaveValue("");
		await expect(search).toBeFocused();
	});

	test(`${list.api} : délai, caractères spéciaux, indicateur et annulation à la navigation`, async ({ page }) => {
		await page.setViewportSize({ ...page.viewportSize(), height: 240 });
		await page.goto(`/#${list.route}`);
		await expect(page.getByRole("listitem").getByText(list.first, { exact: true })).toBeVisible();
		await page.clock.install();
		await page.clock.pauseAt(new Date(Date.now() + 100));
		const requests = [];
		await page.route(`**/api/${list.api}?**`, route => { requests.push(route); });
		const search = page.getByRole("textbox", { name: "Rechercher...", exact: true });
		const special = "été + & ? # introuvable";
		await search.fill(special);
		await page.clock.fastForward(999);
		expect(requests).toHaveLength(0);
		await page.clock.fastForward(1);
		await expect.poll(() => requests.length).toBe(1);
		const url = new URL(requests[0].request().url());
		expect(url.searchParams.get("search")).toBe(special);
		expect(url.searchParams.get("page")).toBe("1");
		expect(url.searchParams.get("page_size")).toBe("3");
		await expect(search).toBeEnabled();
		const loading = page.getByRole("status", { name: "Chargement en cours", exact: true });
		await expect(loading).toHaveCount(1);
		await expect(page.locator(".infinite-list .spinner.animated")).toBeInViewport();
		await requests[0].continue();
		await expect(page.getByText(list.empty, { exact: true })).toBeVisible();
		await expect(loading).toHaveCount(0);
		await page.getByRole("button", { name: "Effacer la recherche", exact: true }).click();
		await page.clock.fastForward(999);
		expect(requests).toHaveLength(1);
		await page.clock.fastForward(1);
		await expect.poll(() => requests.length).toBe(2);
		expect(new URL(requests[1].request().url()).searchParams.has("search")).toBe(false);
		await requests[1].continue();
		await expect(search).toHaveValue("");
		await expect(page.getByRole("listitem").getByText(list.first, { exact: true })).toBeVisible();
		await search.fill("recherche abandonnée");
		await page.clock.fastForward(100);
		await page.clock.resume();
		await page.getByRole("link", { name: list.otherLink, exact: true }).evaluate(link => link.click());
		await expect(page.getByRole("listitem").getByText(list.otherFirst, { exact: true })).toBeVisible();
		await page.clock.runFor(1100);
		expect(requests).toHaveLength(2);
		await page.getByRole("link", { name: list.link, exact: true }).evaluate(link => link.click());
		await expect(search).toHaveValue("");
		await expect(page.getByRole("listitem").getByText(list.first, { exact: true })).toBeVisible();
		await page.clock.runFor(1100);
		expect(requests).toHaveLength(2);
	});
}

test("films : fondu du fond au survol et au retrait", async ({ page }, testInfo) => {
	await page.goto("/");
	const movie = page.locator(".movie-list-item").filter({ hasText: "Film de test 02" });
	await expect(movie).toBeVisible();
	await page.mouse.move(0, 0);
	await expect(movie).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
	for (const hovered of [true, false]) {
		if (hovered) { await movie.hover({ position: { x: 30, y: 15 } }); }
		else { await page.mouse.move(0, 0); }
		let transition;
		await expect.poll(async () => {
			transition = await movie.evaluate((element, expectedHover) => {
				if (element.matches(":hover") !== expectedHover) { return null; }
				const animation = element.getAnimations().find((item) => item.transitionProperty === "background-color");
				if (!animation) { return null; }
				animation.pause();
				animation.currentTime = 250;
				const result = {
					duration: animation.effect.getTiming().duration,
					color: getComputedStyle(element).backgroundColor,
				};
				animation.finish();
				return result;
			}, hovered);
			return transition;
		}, { intervals: [16, 32, 64] }).not.toBeNull();
		expect(transition.duration).toBe(500);
		const alpha = Number(transition.color.match(/[\d.]+/g).at(-1));
		expect(alpha).toBeGreaterThan(0);
		expect(alpha).toBeLessThan(0.2);
		await expect(movie).toHaveCSS("background-color", hovered ? "rgba(139, 69, 19, 0.2)" : "rgba(0, 0, 0, 0)");
		await saveScreenshot(page, testInfo, hovered ? "hover.png" : "rest.png");
	}
});

test("utilisateurs : en-têtes alignés avec les données et le défilement", async ({ page }, testInfo) => {
	await page.goto("/#/users/list");
	await expect(page.getByRole("listitem").getByText("alice", { exact: true })).toBeVisible();
	async function expectAlignedColumns() {
		await expect.poll(() => page.locator(".user-list").evaluate((list) => {
			const headers = [...list.querySelector(".list-subheader").children];
			const offsets = [...list.querySelectorAll("[role=listitem] .user-row")].flatMap((row) => headers.flatMap((header, index) => {
				if (index === 0 || getComputedStyle(header).display === "none") { return []; }
				const heading = document.createRange();
				heading.selectNodeContents(header);
				const data = document.createRange();
				data.selectNodeContents(row.children[index]);
				return [Math.abs(heading.getBoundingClientRect().x - data.getBoundingClientRect().x)];
			}));
			return Math.max(...offsets);
		})).toBeLessThan(1);
	}
	await expectAlignedColumns();
	await saveScreenshot(page, testInfo, "users-aligned.png");
	const viewport = page.viewportSize();
	await page.setViewportSize({ ...viewport, height: 230 });
	await expect.poll(() => page.locator(".user-list .infinite-list").evaluate((list) => list.scrollHeight > list.clientHeight)).toBe(true);
	await expectAlignedColumns();
	await saveScreenshot(page, testInfo, "users-scroll.png");
	await page.setViewportSize(viewport);
	if (viewport.width > 600) {
		await page.getByRole("listitem").getByText("alice", { exact: true }).click();
		await expect(page.getByLabel("Pseudo", { exact: true })).toHaveValue("Alice");
		await expectAlignedColumns();
		await saveScreenshot(page, testInfo, "users-detail.png");
		await page.setViewportSize({ ...viewport, width: 800 });
		await expectAlignedColumns();
		await saveScreenshot(page, testInfo, "users-tablet-detail.png");
	}
});

test("utilisateurs : remplissage initial et pagination au défilement", async ({ page, request, usersToCleanUp }) => {
	const names = Array.from({ length: 8 }, (_, index) => `viewport-${index + 1}`);
	usersToCleanUp.push(...names);
	for (const name of names) {
		const response = await request.post("/api/users", { data: {
			name, active: true, password: "abcd", pseudo: "Pagination", description: "", sexe: "M",
		} });
		expect(response.ok()).toBe(true);
	}
	await page.setViewportSize({ ...page.viewportSize(), height: 350 });
	let firstPage;
	await page.route("**/api/users?*", route => { firstPage = route; }, { times: 1 });
	await page.goto("/#/users/list");
	const list = page.locator(".user-list .infinite-list");
	const rows = list.getByRole("listitem");
	await expect.poll(() => Boolean(firstPage)).toBe(true);
	await expect(list.locator(".spinner")).toHaveClass(/animated/);
	const search = page.getByRole("textbox", { name: "Rechercher...", exact: true });
	await expect(search).toBeEnabled();
	await expect(search).toBeFocused();
	await firstPage.continue();
	await expect(rows).toHaveCount(6);
	await expect(search).toBeFocused();
	expect(await list.evaluate(el => el.scrollTop)).toBe(0);
	const create = page.getByRole("link", { name: "Créer un utilisateur" });
	await create.focus();
	await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
	await expect(rows).toHaveCount(9);
	await expect(create).toBeFocused();
	expect(await list.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
	await search.fill("viewport");
	await expect(rows).toHaveCount(6);
	await expect.poll(() => list.evaluate(el => el.scrollTop)).toBe(0);
});

// Les tests dédiés au délai vérifient séparément le seuil de 1 000 ms.
async function fillUserName(page, value) {
	await page.getByRole("textbox", { name: "Nom *", exact: true }).fill(value);
	await page.clock.fastForward(1000);
}

async function createUserAndCheckDuplicate(page, request, name, url) {
	await page.goto("/#/users/create");
	await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeFocused();
	await fillUserName(page, name);
	await page.getByLabel("Mot de passe *", { exact: true }).fill("abcd");
	await page.getByLabel("Description *", { exact: true }).fill(`Création ${name}`);
	await page.getByRole("combobox", { name: "Genre *", exact: true }).press("ArrowDown");
	await page.getByRole("option", { name: "Femme", exact: true }).click();
	await expect(page.getByRole("button", { name: "Enregistrer", exact: true })).toBeEnabled();
	await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
	await expect(page.locator(".user-detail .detail-title")).toHaveText(name);
	expect((await request.head(url)).status()).toBe(204);
	expect(await (await request.get(url)).json()).toMatchObject({ name, description: `Création ${name}` });
	await page.getByRole("button", { name: "Fermer", exact: true }).click();
	await expect(page.locator(".user-detail")).toHaveCount(0);
	await page.getByRole("link", { name: "Créer un utilisateur", exact: true }).click();
	await fillUserName(page, name);
	await expect(page.getByText("Le nom d'utilisateur existe déjà", { exact: true })).toBeVisible();
	page.once("dialog", dialog => dialog.accept());
	await page.getByRole("button", { name: "Fermer", exact: true }).click();
	await expect(page.locator(".user-detail")).toHaveCount(0);
}

test("utilisateurs : validation, création, modification et suppression", async ({ page, request, usersToCleanUp }, testInfo) => {
	const requiredLabels = ["Nom *", "Mot de passe *", "Description *", "Genre *"];
	await page.clock.install();
	await page.goto("/#/users/list");
	await expect(page.getByRole("listitem").getByText("alice", { exact: true })).toBeVisible();
	await saveScreenshot(page, testInfo, "users.png");
	await page.getByRole("link", { name: "Créer un utilisateur" }).click();
	await expect(page.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
	for (const label of requiredLabels) {
		await expect(page.getByLabel(label, { exact: true })).toHaveJSProperty("required", true);
		await expect(page.getByLabel(label, { exact: true })).toHaveCSS("color", "rgb(0, 0, 0)");
	}
	await expect(page.getByLabel("Pseudo", { exact: true })).toHaveJSProperty("required", false);
	await expect(page.getByLabel("Pseudo", { exact: true })).toHaveCSS("color", "rgb(0, 0, 0)");
	await expect(page.getByText("* obligatoire", { exact: true })).toBeInViewport();
	await expect(page.getByText("* obligatoire", { exact: true })).toHaveCSS("color", "rgba(0, 0, 0, 0.6)");
	const password = page.getByLabel("Mot de passe *", { exact: true });
	await expect(password).toHaveAttribute("type", "password");
	await saveScreenshot(page, testInfo, "create.png");
	await fillUserName(page, "alice");
	await expect(page.getByText("Le nom d'utilisateur existe déjà", { exact: true })).toBeVisible();
	await password.fill("abc");
	await page.getByRole("button", { name: "Afficher le mot de passe", exact: true }).click();
	await expect(password).toHaveAttribute("type", "text");
	await expect(password).toHaveValue("abc");
	await page.getByRole("button", { name: "Masquer le mot de passe", exact: true }).press("Enter");
	await expect(password).toHaveAttribute("type", "password");
	await expect(password).toHaveValue("abc");
	await expect(page.getByText("Le mot de passe doit contenir au moins 4 caractères")).toBeVisible();
	await saveScreenshot(page, testInfo, "validation.png");
	const name = `nouveau-${testInfo.project.name}`;
	usersToCleanUp.push(name);
	await fillUserName(page, name);
	await password.fill("abcd");
	await page.getByLabel("Pseudo", { exact: true }).fill("Nouveau");
	await page.getByLabel("Description *", { exact: true }).fill("Compte temporaire");
	await page.getByRole("combobox", { name: "Genre *", exact: true }).press("ArrowDown");
	await page.getByRole("option", { name: "Femme" }).click();
	await expect(page.getByRole("button", { name: "Enregistrer" })).toBeEnabled();
	await page.getByRole("button", { name: "Enregistrer" }).click();
	await expect(page).toHaveURL(new RegExp(`/users/edit/${name}$`));
	await expect(page.locator(".v-snackbar")).toContainText(`L'utilisateur '${name}' a été créé`);
	await expect(page.getByRole("textbox", { name: "Nom *", exact: true })).toHaveCount(0);
	for (const label of requiredLabels.slice(1)) {
		await expect(page.getByLabel(label, { exact: true })).toHaveJSProperty("required", true);
		await expect(page.getByLabel(label, { exact: true })).toHaveCSS("color", "rgb(0, 0, 0)");
	}
	await expect(page.getByText("* obligatoire", { exact: true })).toBeInViewport();
	await expect(page.getByLabel("Description *", { exact: true })).toHaveValue("Compte temporaire");
	await expect(page.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
	await expect(password).toHaveAttribute("type", "password");
	await page.getByRole("button", { name: "Afficher le mot de passe", exact: true }).click();
	await expect(password).toHaveAttribute("type", "text");
	await expect(password).toHaveValue("abcd");
	await expect(page.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
	await saveScreenshot(page, testInfo, "password-visible.png");
	await page.getByRole("button", { name: "Masquer le mot de passe", exact: true }).click();
	await expect(password).toHaveAttribute("type", "password");
	await expect(password).toHaveValue("abcd");
	await page.getByText("* obligatoire", { exact: true }).click();
	await saveScreenshot(page, testInfo, "edit.png");
	await page.getByLabel("Description *", { exact: true }).fill("Description modifiée");
	await page.getByRole("button", { name: "Enregistrer" }).click();
	await expect(page.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
	expect((await (await request.get(`/api/users/${name}`)).json()).description).toBe("Description modifiée");
	await expect(page.locator(".v-snackbar")).toContainText(`L'utilisateur '${name}' a été mis à jour`);
	await page.getByRole("button", { name: "Supprimer", exact: true }).click();
	await expect(page.getByRole("dialog", { name: "Confirmer la suppression" })).toBeVisible();
	await saveScreenshot(page, testInfo, "delete-confirm.png");
	await page.getByRole("button", { name: "Non", exact: true }).click();
	expect((await request.head(`/api/users/${name}`)).status()).toBe(204);
	await page.getByRole("button", { name: "Supprimer", exact: true }).click();
	await page.getByRole("button", { name: "Oui", exact: true }).click();
	await expect(page).toHaveURL(/\/users\/list$/);
	await expect(page.locator(".v-snackbar")).toContainText(`L'utilisateur '${name}' a été supprimé`);
	expect((await request.head(`/api/users/${name}`)).status()).toBe(404);
});

for (const name of ["cor02-nom", "cor02-Élodie Dupont", "cor02-nom#suffixe", "cor02-nom?option=1", "cor02-nom%23suffixe", "cor02-nom%"]) {
	// Les noms avec # et %23 doivent rester distincts jusque dans les écritures.
	const fullCrud = name === "cor02-nom#suffixe" || name === "cor02-nom%23suffixe";
	test(`utilisateurs COR-02 : ${fullCrud ? "CRUD et " : ""}identité exacte pour ${name}`, coverage(name === "cor02-nom%23suffixe"), async ({ page, request, usersToCleanUp }) => {
		const url = `/api/users/${encodeURIComponent(name)}`;
		const witnesses = ["cor02-nom", "cor02-nom#suffixe", "cor02-nom%23suffixe"].filter(other => other !== name);
		usersToCleanUp.push(name, ...witnesses);
		for (const other of witnesses) {
			expect((await request.post("/api/users", { data: {
				name: other, password: "abcd", pseudo: other, description: `Témoin ${other}`, sexe: "F",
			} })).status()).toBe(201);
		}
		expect((await request.head(url)).status()).toBe(404);
		await page.clock.install();
		if (fullCrud) {
			await createUserAndCheckDuplicate(page, request, name, url);
		} else {
			expect((await request.post("/api/users", { data: {
				name, password: "abcd", pseudo: "", description: `Création ${name}`, sexe: "F",
			} })).status()).toBe(201);
			await page.goto("/#/users/list");
			await expect(page.getByRole("listitem").getByText("alice", { exact: true })).toBeVisible();
			await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeFocused();
		}
		await page.getByRole("textbox", { name: "Rechercher...", exact: true }).fill(name);
		await page.clock.fastForward(1000);
		const row = page.getByRole("listitem").filter({ has: page.getByText(name, { exact: true }) });
		const avatar = row.getByRole("img", { name, exact: true });
		await expect(avatar).toHaveAttribute("src", `${url}/avatar`);
		await expect.poll(() => avatar.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
		await avatar.click();
		await expect(page.locator(".user-detail .detail-title")).toHaveText(name);
		const detailUrl = page.url();
		expect(decodeURIComponent(new URL(detailUrl).hash)).toBe(`#/users/edit/${name}`);
		await page.reload();
		await expect(page).toHaveURL(detailUrl);
		await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeFocused();
		await expect(page.locator(".user-detail .detail-title")).toHaveText(name);
		const description = page.getByLabel("Description *", { exact: true });
		await expect(description).toHaveValue(`Création ${name}`);
		if (!fullCrud) { return; }
		// Laisser Vuetify terminer l’autofocus différé de la recherche avant la saisie.
		await page.clock.fastForward(100);
		await description.fill(`Modification ${name}`);
		await expect(description).toBeFocused();
		await expect(description).toHaveValue(`Modification ${name}`);
		await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toHaveValue("");
		await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
		await expect(page.locator(".v-snackbar")).toContainText(`L'utilisateur '${name}' a été mis à jour`);
		expect(await (await request.get(url)).json()).toMatchObject({ name, description: `Modification ${name}` });
		await page.getByRole("button", { name: "Supprimer", exact: true }).click();
		await page.getByRole("button", { name: "Oui", exact: true }).click();
		await expect(page).toHaveURL(/\/users\/list$/);
		expect((await request.head(url)).status()).toBe(404);
		for (const other of witnesses) {
			expect(await (await request.get(`/api/users/${encodeURIComponent(other)}`)).json())
				.toMatchObject({ name: other, description: `Témoin ${other}` });
		}
	});
}

test("utilisateurs : confirmer l'abandon avant la validation du nom", async ({ page }) => {
	await page.goto("/#/users/create");
	const name = page.getByLabel("Nom *", { exact: true });
	const close = page.getByRole("button", { name: "Fermer", exact: true });
	await expect(name).toBeVisible();
	// Attendre l’autofocus de la recherche avant de figer l’horloge et de saisir le nom.
	await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeFocused();
	await page.clock.install();
	await page.clock.pauseAt(new Date(Date.now() + 100));
	await name.fill("nom-en-attente");
	await expect(name).toHaveValue("nom-en-attente");
	async function closeBeforeValidation() {
		await close.click();
		// Laisser passer le setTimeout de la garde Vuetify sans atteindre les 1 000 ms de validation du nom.
		await page.clock.runFor(10);
	}
	await Promise.all([
		page.waitForEvent("dialog", { timeout: 5000 }).then(dialog => dialog.dismiss()),
		closeBeforeValidation(),
	]);
	await expect(page).toHaveURL(/\/users\/create$/);
	await expect(name).toHaveValue("nom-en-attente");
	await Promise.all([
		page.waitForEvent("dialog", { timeout: 5000 }).then(dialog => dialog.accept()),
		closeBeforeValidation(),
	]);
	await expect(page).toHaveURL(/\/users\/list$/);
	await page.clock.resume();
});

test("utilisateurs : délai du nom, validation en attente et pseudo facultatif", async ({ page }) => {
	await page.goto("/#/users/create");
	await expect(page.getByLabel("Nom *", { exact: true })).toBeVisible();
	// Attendre l'autofocus de la toolbar différée avant de saisir dans le détail.
	await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeFocused();
	const save = page.getByRole("button", { name: "Enregistrer", exact: true });
	await page.getByLabel("Mot de passe *", { exact: true }).fill("abcd");
	await expect(page.getByLabel("Mot de passe *", { exact: true })).toHaveValue("abcd");
	await page.getByLabel("Description *", { exact: true }).fill("Description temporaire");
	await page.getByLabel("Description *", { exact: true }).fill("");
	await expect(page.getByText("La description est obligatoire", { exact: true })).toBeVisible();
	await page.getByLabel("Description *", { exact: true }).fill("Compte temporaire");
	await expect(save).toBeDisabled();
	await page.getByRole("combobox", { name: "Genre *", exact: true }).press("ArrowDown");
	await page.getByRole("option", { name: "Femme", exact: true }).click();
	await expect(page.getByLabel("Pseudo", { exact: true })).toHaveValue("");
	let validation;
	await page.route("**/api/users/mod04-disponible", route => { validation = route; });
	await page.clock.install();
	await page.clock.pauseAt(new Date(Date.now() + 100));
	await page.getByLabel("Nom *", { exact: true }).fill("mod04-disponible");
	await page.clock.fastForward(999);
	await expect(page.getByText("Vérification du nom en cours", { exact: true })).toHaveCount(0);
	await expect(save).toBeDisabled();
	await page.clock.fastForward(1);
	await expect(page.getByText("Vérification du nom en cours", { exact: true })).toBeVisible();
	await expect(save).toBeDisabled();
	await expect.poll(() => Boolean(validation)).toBe(true);
	await validation.continue();
	// L'horloge ne doit plus retenir la transition de sortie du message Vuetify.
	await page.clock.resume();
	await expect(page.getByText("Vérification du nom en cours", { exact: true })).toHaveCount(0);
	await expect(save).toBeEnabled();
	page.once("dialog", dialog => dialog.accept());
	await page.getByRole("button", { name: "Fermer", exact: true }).click();
	await expect(page).toHaveURL(/\/users\/list$/);
});

test("formulaire : abandon refusé puis accepté, état réinitialisé entre utilisateurs", async ({ page }) => {
	await page.goto("/#/users/edit/alice");
	await expect(page.getByLabel("Pseudo", { exact: true })).toHaveValue("Alice");
	await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeFocused();
	await page.getByRole("button", { name: "Afficher le mot de passe", exact: true }).click();
	await expect(page.getByLabel("Mot de passe *", { exact: true })).toHaveAttribute("type", "text");
	await expect(page.getByRole("button", { name: "Enregistrer", exact: true })).toBeDisabled();
	await expect(page.getByLabel("Pseudo", { exact: true })).toHaveCSS("font-weight", "400");
	await page.getByLabel("Pseudo", { exact: true }).fill("Modification à abandonner");
	await expect(page.getByLabel("Pseudo", { exact: true })).toHaveCSS("font-weight", "700");
	const close = page.getByRole("button", { name: "Fermer", exact: true });
	// L’URL et le pseudo restent identiques tant que la première confirmation n’a pas été traitée.
	await Promise.all([
		page.waitForEvent("dialog").then(dialog => dialog.dismiss()),
		close.click(),
	]);
	await expect(page).toHaveURL(/\/users\/edit\/alice$/);
	await expect(page.getByLabel("Pseudo", { exact: true })).toHaveValue("Modification à abandonner");
	await Promise.all([
		page.waitForEvent("dialog").then(dialog => dialog.accept()),
		close.click(),
	]);
	await expect(page).toHaveURL(/\/users\/list$/);
	await expect(close).toHaveCount(0);
	await page.getByRole("listitem").getByText("bruno", { exact: true }).click();
	await expect(page.getByLabel("Pseudo", { exact: true })).toHaveValue("Bruno");
	await expect(page.getByLabel("Pseudo", { exact: true })).toHaveCSS("font-weight", "400");
	await expect(page.getByLabel("Mot de passe *", { exact: true })).toHaveAttribute("type", "password");
	await expect(page.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
	await page.getByRole("button", { name: "Fermer", exact: true }).click();
	await expect(page).toHaveURL(/\/users\/list$/);
});

test("administrateur protégé, menu et informations", async ({ page }, testInfo) => {
	await page.goto("/#/users/edit/serge");
	await expect(page.getByLabel("Pseudo", { exact: true })).toHaveValue("Administrateur");
	await expect(page.getByRole("button", { name: "Supprimer", exact: true })).toBeDisabled();
	await expect(page.getByRole("checkbox", { name: "actif" })).toBeDisabled();
	await page.getByRole("button", { name: "Menu", exact: true }).click();
	const moviesLink = page.getByRole("link", { name: "liste des films", exact: true });
	const usersLink = page.getByRole("link", { name: "gestion des utilisateurs", exact: true });
	await expect(moviesLink).toBeVisible();
	await expect(page.getByText("Menu", { exact: true })).toHaveCSS("color", "rgb(139, 69, 19)");
	for (const title of [moviesLink.getByText("liste des films", { exact: true }), usersLink.getByText("gestion des utilisateurs", { exact: true })]) {
		await expect(title).toHaveCSS("font-size", "14px");
		await expect(title).toHaveCSS("letter-spacing", "0.14px");
	}
	await expect(moviesLink).toHaveCSS("color", "rgb(139, 69, 19)");
	await expect(usersLink).toHaveCSS("color", "rgb(221, 221, 221)");
	await saveScreenshot(page, testInfo, "navigation.png");
	await moviesLink.click();
	await expect(page.getByText("Film de test 01", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Menu", exact: true }).click();
	await expect(moviesLink).toHaveCSS("color", "rgb(221, 221, 221)");
	await expect(usersLink).toHaveCSS("color", "rgb(139, 69, 19)");
	await saveScreenshot(page, testInfo, "navigation-movies.png");
	await moviesLink.click();
	await expect(moviesLink).not.toBeInViewport();
	await page.getByRole("button", { name: "Profil", exact: true }).click();
	await page.getByText("à propos", { exact: true }).click();
	const flash = page.getByRole("dialog", { name: /Filmotheque version/ });
	await expect(flash).toBeVisible();
	await expect(flash.locator(".v-card-title")).toHaveCSS("font-size", "20px");
	await expect(flash.locator(".v-card-text")).toHaveCSS("font-size", "14px");
	await expect(flash.locator(".v-card-text")).toHaveCSS("line-height", "20px");
	await expect(flash.getByRole("heading", { level: 1 }).first()).toHaveCSS("font-size", "28px");
	await expect(flash.locator(".v-card")).toHaveCSS("border-top-left-radius", "15px");
	await expect(flash.locator(".v-card-title")).toHaveCSS("border-bottom-width", "1px");
	await expect(page.getByRole("button", { name: "OK", exact: true })).toHaveCSS("font-size", "14px");
	await expect(page.getByRole("button", { name: "OK", exact: true })).toBeInViewport();
	const nodejsLink = flash.getByRole("link", { name: "nodejs", exact: true });
	await expect(nodejsLink).toHaveCSS("color", "rgb(221, 221, 221)");
	await expect(nodejsLink).toHaveCSS("text-decoration-line", "underline");
	await expect(nodejsLink).toHaveAttribute("href", "https://nodejs.org/fr/");
	await saveScreenshot(page, testInfo, "about.png");
	const urlBeforeChangelog = page.url();
	const changelog = flash.getByRole("heading", { name: "Changelog", exact: true });
	await expect(changelog).not.toBeInViewport();
	await flash.getByRole("link", { name: "Changelog", exact: true }).click();
	await expect(flash).toBeVisible();
	await expect(changelog).toBeInViewport();
	await expect(page).toHaveURL(urlBeforeChangelog);
	await expect(page.getByRole("button", { name: "OK", exact: true })).toBeInViewport();
	await saveScreenshot(page, testInfo, "changelog.png");
	await page.getByRole("button", { name: "OK", exact: true }).click();
	await expect(page.getByText("Film de test 01", { exact: true })).toBeVisible();
	await expect(page.locator(".movie-list-tools-bar input")).toBeFocused();

	await page.getByRole("button", { name: "Menu", exact: true }).click();
	await usersLink.click();
	await expect(page.locator(".user-tools-bar input")).toBeVisible();
	await page.getByRole("button", { name: "Profil", exact: true }).click();
	await page.getByText("à propos", { exact: true }).click();
	await expect(flash).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(flash).toBeHidden();
	await expect(page.locator(".user-tools-bar input")).toBeFocused();
});

test("erreur API affichée et recherche réutilisable après fermeture", async ({ page }, testInfo) => {
	await page.goto("/#/movies");
	await expect(page.getByText("Film de test 01", { exact: true })).toBeVisible();
	for (const scenario of [
		{ name: "json", response: { status: 500, json: { error_description: "Erreur de test" } }, detail: "500 (Erreur de test)" },
		{ name: "html", response: { status: 503, contentType: "text/html", body: "<h1>Indisponible</h1>" }, detail: "503" },
		{ name: "network", detail: "Failed to fetch" },
	]) {
		await page.route("**/api/movies?**", (route) => scenario.response ? route.fulfill(scenario.response) : route.abort("failed"));
		await page.reload();
		const dialog = page.getByRole("dialog", { name: "ERREUR", exact: true });
		await expect(dialog).toBeVisible();
		await expect(dialog).toContainText("Impossible de récupérer la liste des films");
		await expect(dialog).toContainText(scenario.detail);
		await saveScreenshot(page, testInfo, `error-${scenario.name}.png`);
		await page.getByRole("button", { name: "OK", exact: true }).click();
		await page.unroute("**/api/movies?**");
		await page.getByRole("textbox", { name: "Rechercher...", exact: true }).fill("Film de test 03");
		await expect(page.getByText("Film de test 03", { exact: true })).toBeVisible();
	}
});

for (const validation of [false, true]) {
	test(`utilisateurs : erreurs du ${validation ? "contrôle du nom" : "chargement du détail"} et récupération`, async ({ page }, testInfo) => {
		if (validation) { await page.clock.install(); }
		await page.goto("/#/users/list");
		await expect(page.getByRole("listitem").getByText("alice", { exact: true })).toBeVisible();
		await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeFocused();
		const scenarios = [
			{ response: { status: 500, json: { error_description: "Erreur de test" } }, detail: "500 (Erreur de test)" },
			{ response: { status: 503, contentType: "text/html", body: "<h1>Indisponible</h1>" }, detail: "503" },
			{ detail: "Failed to fetch" },
		];
		// Sur mobile, vérifier le dialogue et la reprise avec une erreur JSON.
		for (const scenario of testInfo.project.name === "mobile" ? scenarios.slice(0, 1) : scenarios) {
			await page.route("**/api/users/alice", route => scenario.response ? route.fulfill(scenario.response) : route.abort("failed"));
			if (validation) {
				await page.getByRole("link", { name: "Créer un utilisateur" }).click();
				await fillUserName(page, "alice");
			} else { await page.getByRole("listitem").getByText("alice", { exact: true }).click(); }
			const dialog = page.getByRole("dialog", { name: "ERREUR", exact: true });
			await expect(dialog).toHaveCount(1);
			await expect(dialog).toContainText(validation ?
				"Impossible de savoir si l'utilisateur 'alice' existe" : "Impossible de récupérer l'utilisateur alice");
			await expect(dialog).toContainText(scenario.detail);
			await dialog.getByRole("button", { name: "OK", exact: true }).click();
			await page.unroute("**/api/users/alice");
			if (validation) {
				await expect(page.getByRole("button", { name: "Fermer", exact: true })).toBeEnabled();
				const existingName = page.waitForResponse("**/api/users/bruno");
				await fillUserName(page, "bruno");
				expect((await existingName).status()).toBe(204);
				await expect(page.getByText("Le nom d'utilisateur existe déjà", { exact: true })).toBeVisible();
				const availableName = page.waitForResponse("**/api/users/mod03-disponible");
				await fillUserName(page, "mod03-disponible");
				expect((await availableName).status()).toBe(404);
				await expect(page.getByText("Le nom d'utilisateur existe déjà", { exact: true })).toHaveCount(0);
				await expect(page.getByText("Vérification du nom en cours", { exact: true })).toHaveCount(0);
			} else {
				await expect(page).toHaveURL(/\/users\/list$/);
				await page.getByRole("listitem").getByText("alice", { exact: true }).click();
				await expect(page.getByLabel("Pseudo", { exact: true })).toHaveValue("Alice");
			}
			await expect(page.locator(".user-detail .spinner")).not.toHaveClass(/animated/);
			if (validation) { page.once("dialog", dialog => dialog.accept()); }
			await page.getByRole("button", { name: "Fermer", exact: true }).click();
			await expect(page).toHaveURL(/\/users\/list$/);
			await expect(page.locator(".user-detail")).toHaveCount(0);
		}
	});
}

for (const operation of [
	{ type: "created", method: "POST", verb: "créer" },
	{ type: "updated", method: "PATCH", verb: "sauver" },
	{ type: "deleted", method: "DELETE", verb: "supprimer" },
]) {
	const openForm = async (page, name) => {
		if (operation.type === "created") { await page.clock.install(); }
		await page.goto("/#/users/list");
		await expect(page.getByRole("listitem").getByText("alice", { exact: true })).toBeVisible();
		await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeFocused();
		if (operation.type === "created") {
			await page.getByRole("link", { name: "Créer un utilisateur" }).click();
			await fillUserName(page, name);
			await page.getByLabel("Mot de passe *", { exact: true }).fill("abcd");
			await page.getByLabel("Description *", { exact: true }).fill("Compte de test MOD-03");
			await page.getByRole("combobox", { name: "Genre *", exact: true }).press("ArrowDown");
			await page.getByRole("option", { name: "Femme" }).click();
		} else {
			await page.getByRole("listitem").getByText(name, { exact: true }).click();
			await expect(page.getByLabel("Pseudo", { exact: true })).toHaveValue("Alice");
		}
		if (operation.type !== "deleted") {
			await page.getByLabel("Pseudo", { exact: true }).fill("Modification MOD-03");
			await expect(page.getByRole("button", { name: "Enregistrer", exact: true })).toBeEnabled();
		}
	};
	const submit = async page => {
		if (operation.type === "deleted") {
			await page.getByRole("button", { name: "Supprimer", exact: true }).click();
			await page.getByRole("button", { name: "Oui", exact: true }).click();
		} else { await page.getByRole("button", { name: "Enregistrer", exact: true }).click(); }
	};

	test(`utilisateurs ${operation.type} : refus JSON, HTML et réseau, puis récupération`, async ({ page }, testInfo) => {
		const name = operation.type === "created" ? `mod03-${testInfo.project.name}` : "alice";
		await openForm(page, name);
		for (const scenario of [
			{ response: { status: 403, json: { error_description: "Mutation refusée" } }, detail: "Request failed with status code 403 (Mutation refusée)" },
			{ response: { status: 503, contentType: "text/html", body: "<h1>Indisponible</h1>" }, detail: "Request failed with status code 503" },
			{ detail: "Failed to fetch" },
		]) {
			await page.route("**/api/users**", route => {
				if (route.request().method() !== operation.method) { return route.continue(); }
				return scenario.response ? route.fulfill(scenario.response) : route.abort("failed");
			});
			await submit(page);
			const dialog = page.getByRole("dialog", { name: "ERREUR", exact: true });
			await expect(dialog).toHaveCount(1);
			await expect(dialog).toContainText(`Impossible de ${operation.verb} l'utilisateur ${name}`);
			await expect(dialog).toContainText(scenario.detail);
			await dialog.getByRole("button", { name: "OK", exact: true }).click();
			await expect(page.locator(".user-detail .spinner")).not.toHaveClass(/animated/);
			await expect(page.getByRole("button", { name: "Fermer", exact: true })).toBeEnabled();
			await expect(page.locator(".v-snackbar")).not.toBeVisible();
			await expect(page.getByRole("button", { name: operation.type === "deleted" ? "Supprimer" : "Enregistrer", exact: true })).toBeEnabled();
			await page.unroute("**/api/users**");
		}
		// Abandonner reste possible après le refus ; un seul dialogue, aucune relance globale.
		page.once("dialog", dialog => dialog.accept());
		await page.getByRole("button", { name: "Fermer", exact: true }).click();
		await expect(page).toHaveURL(/\/users\/list$/);
	});

	test(`utilisateurs ${operation.type} : mutation réussie puis rafraîchissement refusé`, async ({ page, request, usersToCleanUp }, testInfo) => {
		const name = `cor04-${operation.type}-${testInfo.project.name}`;
		usersToCleanUp.push(name);
		if (operation.type !== "created") {
			const response = await request.post("/api/users", { data: {
				name, active: true, password: "abcd", pseudo: "Alice", description: "Compte COR-04", sexe: "F",
			} });
			expect(response.ok()).toBe(true);
		}
		await openForm(page, name);
		const confirmations = [];
		page.on("dialog", dialog => { confirmations.push(dialog.message()); return dialog.dismiss(); });
		const previousList = await page.locator(".user-list [role=listitem]").allTextContents();
		const refreshes = [];
		const writes = [];
		await page.route("**/api/users**", route => {
			if (["POST", "PATCH", "DELETE"].includes(route.request().method())) {
				writes.push(route.request().method());
				return route.continue();
			}
			if (route.request().method() === "GET" && new URL(route.request().url()).pathname === "/api/users") {
				refreshes.push(route);
				return;
			}
			return route.continue();
		});
		await submit(page);
		await expect.poll(() => refreshes.length).toBe(1);
		// L'émission updated ne fait pas attendre le rafraîchissement au formulaire.
		await expect(page.locator(".user-detail .spinner")).not.toHaveClass(/animated/);
		await expect(page.getByRole("button", { name: "Enregistrer", exact: true })).toBeDisabled();
		await expect(page.getByRole("button", { name: "Fermer", exact: true })).toBeEnabled({ enabled: operation.type !== "deleted" });
		await expect(page.getByLabel("Pseudo", { exact: true })).toBeEnabled({ enabled: operation.type !== "deleted" });
		await expect(page.locator(".v-snackbar")).not.toBeVisible();
		await refreshes[0].fulfill({ status: 503, json: { error_description: "Rafraîchissement refusé" } });
		await expect(page).toHaveURL(new RegExp(operation.type === "deleted" ? "/users/list$" : `/users/edit/${name}$`));
		const success = { created: "créé", updated: "mis à jour", deleted: "supprimé" }[operation.type];
		await expect(page.locator(".v-snackbar")).toContainText(`L'utilisateur '${name}' a été ${success}`);
		const warning = page.getByRole("status").filter({ hasText: "La liste n'a pas pu être actualisée" });
		await expect(warning).toContainText("Les données affichées ne sont pas à jour");
		await expect(warning).toBeInViewport();
		await expect(page.getByRole("dialog", { name: "ERREUR", exact: true })).toHaveCount(0);
		expect(await page.locator(".user-list [role=listitem]").allTextContents()).toEqual(previousList);
		await saveScreenshot(page, testInfo, "refresh-failed.png");
		// Vérifier la mutation sur le vrai backend temporaire, indépendamment de la liste retenue.
		if (operation.type === "deleted") {
			expect((await request.head(`/api/users/${name}`)).status()).toBe(404);
			await expect(page.locator(".user-detail")).toHaveCount(0);
		} else {
			expect((await (await request.get(`/api/users/${name}`)).json()).pseudo).toBe("Modification MOD-03");
			await expect(page.getByLabel("Nom *", { exact: true })).toHaveCount(0);
			await expect(page.getByLabel("Pseudo", { exact: true })).toHaveValue("Modification MOD-03");
			await expect(page.getByLabel("Pseudo", { exact: true })).toBeEnabled();
			await expect(page.getByRole("button", { name: "Enregistrer", exact: true })).toBeDisabled();
			await expect(page.getByRole("button", { name: "Fermer", exact: true })).toBeEnabled();
		}
		const retry = page.getByRole("button", { name: "Actualiser la liste", exact: true });
		await retry.click();
		await expect.poll(() => refreshes.length).toBe(2);
		await expect(retry).toBeDisabled();
		await refreshes[1].abort("failed");
		await expect(retry).toBeEnabled();
		await expect(warning).toBeInViewport();
		await saveScreenshot(page, testInfo, "refresh-failed-again.png");
		// La navigation reste disponible après le nouvel échec, sans faux état sale.
		if (operation.type !== "deleted") {
			await page.getByRole("button", { name: "Fermer", exact: true }).click();
			await expect(page).toHaveURL(/\/users\/list$/);
		}
		await page.getByRole("link", { name: "liste des films", exact: true }).evaluate(link => link.click());
		await expect(page).toHaveURL(/\/movies$/);
		await page.getByRole("link", { name: "gestion des utilisateurs", exact: true }).evaluate(link => link.click());
		await expect(page).toHaveURL(/\/users\/list$/);
		await expect(warning).toBeVisible();
		await retry.click();
		await expect.poll(() => refreshes.length).toBe(3);
		await refreshes[2].continue();
		await expect(warning).toHaveCount(0);
		if (operation.type === "deleted") {
			await expect(page.locator(".user-list [role=listitem]").getByText(name, { exact: true })).toHaveCount(0);
		} else {
			const row = page.locator(".user-list [role=listitem]").filter({ hasText: name });
			await expect(row).toBeVisible();
			await expect(row).toContainText("Modification MOD-03");
		}
		await saveScreenshot(page, testInfo, "refresh-recovered.png");
		expect(writes).toEqual([operation.method]);
		expect(confirmations).toEqual([]);
		await page.unroute("**/api/users**");
	});
}

test("utilisateurs : récupération avec filtre et deux pages conservées", async ({ page, request, usersToCleanUp }, testInfo) => {
	const filter = `cor04-pages-${testInfo.project.name}`;
	const names = Array.from({ length: 8 }, (_, index) => `${filter}-${index + 1}`);
	usersToCleanUp.push(...names);
	for (const name of names) {
		expect((await request.post("/api/users", { data: {
			name, active: true, password: "abcd", pseudo: "Avant", description: "Pagination COR-04", sexe: "M",
		} })).ok()).toBe(true);
	}
	const viewport = page.viewportSize();
	await page.setViewportSize({ ...viewport, height: 240 });
	await page.goto("/#/users/list");
	const search = page.getByRole("textbox", { name: "Rechercher...", exact: true });
	await expect(search).toBeFocused();
	await search.fill(filter);
	const rows = page.locator(".user-list [role=listitem]");
	await expect(rows).toHaveCount(3);
	await expect(rows.first()).toContainText(names[0]);
	await page.locator(".user-list .infinite-list").evaluate(list => { list.scrollTop = list.scrollHeight; });
	await expect(rows).toHaveCount(6);
	// Revenir en haut et garder la liste défilante : revenir à pleine hauteur en bas
	// pourrait légitimement demander une troisième page avant la mutation testée.
	await page.locator(".user-list .infinite-list").evaluate(list => { list.scrollTop = 0; });
	await page.setViewportSize({ ...viewport, height: 320 });
	await rows.getByText(names[0], { exact: true }).click();
	await expect(page.getByLabel("Pseudo", { exact: true })).toHaveValue("Avant");
	await page.getByLabel("Pseudo", { exact: true }).fill("Après");
	const reads = [];
	const writes = [];
	await page.route("**/api/users**", route => {
		const method = route.request().method();
		if (["POST", "PATCH", "DELETE"].includes(method)) { writes.push(method); }
		if (method === "GET" && new URL(route.request().url()).pathname === "/api/users") {
			reads.push(route);
			return;
		}
		return route.continue();
	});
	await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
	await expect.poll(() => reads.length).toBe(1);
	await reads[0].fulfill({ status: 503, body: "Indisponible" });
	const warning = page.getByRole("status").filter({ hasText: "La liste n'a pas pu être actualisée" });
	await expect(warning).toBeVisible();
	await page.getByRole("button", { name: "Fermer", exact: true }).click();
	await expect(page).toHaveURL(/\/users\/list$/);
	await expect(rows).toHaveCount(6);
	await expect(rows.first()).toContainText("Avant");
	await page.getByRole("button", { name: "Actualiser la liste", exact: true }).click();
	await expect.poll(() => reads.length).toBe(2);
	await reads[1].continue();
	await expect(warning).toHaveCount(0);
	await expect(rows).toHaveCount(6);
	await expect(rows.first()).toContainText("Après");
	await expect(search).toHaveValue(filter);
	for (const read of reads) {
		const params = new URL(read.request().url()).searchParams;
		expect(Object.fromEntries(params)).toEqual({ page: "1", page_size: "6", search: filter });
	}
	// La relance conserve aussi la prochaine page, pas seulement les six lignes affichées.
	await page.setViewportSize({ ...viewport, height: 240 });
	await page.locator(".user-list .infinite-list").evaluate(list => { list.scrollTop = list.scrollHeight; });
	await expect.poll(() => reads.length).toBe(3);
	expect(Object.fromEntries(new URL(reads[2].request().url()).searchParams)).toEqual({ page: "3", page_size: "3", search: filter });
	await reads[2].continue();
	await expect(rows).toHaveCount(8);
	expect(await rows.locator(".user-row > div:nth-child(2)").allTextContents()).toEqual(names);
	expect(writes).toEqual(["PATCH"]);
	await page.setViewportSize(viewport);
	await page.unroute("**/api/users**");
});

test("statistiques : menu, chargement progressif et position des deux onglets", async ({ page, request, usersToCleanUp }, testInfo) => {
	const names = Array.from({ length: 18 }, (_, index) => `stats-${String(index + 1).padStart(2, "0")}`);
	usersToCleanUp.push(...names);
	for (const name of names) {
		const result = await request.post("/api/users", { data: {
			name, active: true, password: "test-statistiques", pseudo: "Cinéphile", description: "", sexe: "M",
		} });
		expect(result.ok()).toBe(true);
	}
	const filmId = testInfo.project.name === "mobile" ? "72548" : "72547";
	const headers = name => ({ Authorization: `Basic ${btoa(name + ":test-statistiques")}` });
	const download = await request.get(`/api/movies/${filmId}/download`, { headers: headers(names[0]) });
	expect(await download.text()).toBe("Contenu de test");
	for (const name of names.slice(0, 2)) {
		const response = await request.post(`/api/movies/${filmId}/viewing`, { headers: headers(name), data: {} });
		expect(response.status()).toBe(204);
	}

	const reads = [];
	page.on("request", read => {
		const url = new URL(read.url());
		if (url.pathname.startsWith("/api/statistics/")) {
			reads.push({ path: url.pathname, page: url.searchParams.get("page"), size: url.searchParams.get("page_size") });
		}
	});
	await page.goto("/#/movies");
	await page.getByRole("button", { name: "Menu", exact: true }).click();
	await page.getByRole("link", { name: "Statistiques", exact: true }).click();
	await expect(page).toHaveURL(/#\/statistics$/);
	await expect(page.getByRole("heading", { name: "Statistiques" })).toBeVisible();
	await expect(page.getByText("Totaux cumulés des téléchargements et des visionnages")).toBeVisible();

	const filmsTab = page.getByRole("tab", { name: "Films", exact: true });
	const usersTab = page.getByRole("tab", { name: "Utilisateurs", exact: true });
	const films = page.getByRole("tabpanel", { name: "Films" });
	const users = page.getByRole("tabpanel", { name: "Utilisateurs" });
	await expect(filmsTab).toHaveAttribute("aria-selected", "true");
	const filmTable = films.getByRole("table", { name: "Totaux par film" });
	await expect(filmTable.getByRole("columnheader", { name: "Total" })).toHaveAttribute("aria-sort", "descending");
	await expect(filmTable.getByRole("columnheader", { name: "Visionnages" })).toBeVisible();
	const filmDownloadHeading = filmTable.getByRole("columnheader", { name: "Téléchargements" });
	const filmDownloadIcon = filmDownloadHeading.getByRole("button", { name: "Téléchargements" });
	await expect(filmDownloadIcon).toHaveCSS("border-top-width", "0px");
	if (testInfo.project.name === "mobile") {
		await filmDownloadIcon.tap();
	} else {
		await films.getByRole("region").focus();
		await page.keyboard.press("Tab");
		await expect(filmDownloadIcon).toBeFocused();
	}
	await expectTooltip(filmDownloadIcon, "Téléchargements");
	await filmsTab.focus();
	const filmTitle = testInfo.project.name === "mobile" ? "Film de test 04" : "Film de test 03";
	await expect(filmTable.getByRole("row").filter({ hasText: filmTitle }).getByRole("cell")).toHaveText(["1", "2", "3"]);
	expect(reads.some(read => read.path.endsWith("/users"))).toBe(false);

	const scrollToNextPage = async (panel, collection) => {
		const list = panel.getByRole("region");
		const rows = panel.locator("tbody tr");
		if (testInfo.project.name === "desktop") {
			const widths = await panel.getByRole("columnheader").evaluateAll(headers =>
				headers.slice(1).map(header => header.getBoundingClientRect().width));
			expect(widths).toHaveLength(3);
			expect(Math.max(...widths)).toBeLessThanOrEqual(96);
		}
		await expect.poll(() => rows.count()).toBeGreaterThan(3);
		await expect.poll(() => list.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
		const path = `/api/statistics/${collection}`;
		const previousPages = reads.filter(read => read.path === path);
		const nextPage = String(previousPages.length + 1);
		const response = page.waitForResponse(item => {
			const url = new URL(item.url());
			return url.pathname === path && url.searchParams.get("page") === nextPage;
		});
		const previousRows = await rows.count();
		await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
		expect((await response).ok()).toBe(true);
		await expect.poll(() => rows.count()).toBeGreaterThan(previousRows);
		expect(reads.filter(read => read.path === path)).toEqual(
			Array.from({ length: Number(nextPage) }, (_, index) => ({ path, page: String(index + 1), size: "3" })),
		);
		const totals = (await rows.locator("td:last-child").allTextContents()).map(Number);
		expect(totals).toEqual([...totals].sort((a, b) => b - a));
		return list.evaluate(el => el.scrollTop);
	};
	const filmPosition = await scrollToNextPage(films, "movies");
	expect(filmPosition).toBeGreaterThan(0);

	await usersTab.click();
	const accounts = users.getByRole("table", { name: "Totaux par utilisateur" });
	const accountTotals = new Map([[names[0], ["1", "1", "2"]], [names[1], ["0", "1", "1"]]]);
	for (const [name, totals] of accountTotals) {
		const row = accounts.getByRole("row").filter({ hasText: name });
		await expect(row.getByRole("rowheader")).toHaveText(`Cinéphile${name}`);
		await expect(row.locator("img")).toHaveAttribute("src", `/api/users/${name}/avatar`);
		await expect(row.getByRole("cell")).toHaveText(totals);
	}
	const userPosition = await scrollToNextPage(users, "users");
	expect(userPosition).toBeGreaterThan(0);

	await filmsTab.click();
	await expect.poll(() => films.getByRole("region").evaluate(el => el.scrollTop)).toBe(filmPosition);
	await usersTab.click();
	await expect.poll(() => users.getByRole("region").evaluate(el => el.scrollTop)).toBe(userPosition);
	expect(await accounts.evaluate(table => {
		const rows = Array.from(table.tBodies[0].rows);
		return {
			uniformRowHeight: new Set(rows.map(row => row.getBoundingClientRect().height)).size === 1,
			fits: table.scrollWidth <= table.parentElement.clientWidth,
			identityFits: [...rows[0].querySelectorAll(".statistics-name")].every(el => el.clientWidth >= el.scrollWidth),
		};
	})).toEqual({ uniformRowHeight: true, fits: true, identityFits: true });

	await page.getByRole("button", { name: "Menu", exact: true }).click();
	await page.getByRole("link", { name: "gestion des utilisateurs", exact: true }).click();
	const detail = page.locator(".user-detail");
	const counters = detail.locator(".user-counters dd");
	for (const [name, totals] of accountTotals) {
		if (testInfo.project.name === "mobile" && name !== names[0]) {
			await detail.getByRole("button", { name: "Fermer", exact: true }).click();
			await expect(detail).toHaveCount(0);
		}
		await page.getByRole("listitem").getByText(name, { exact: true }).click();
		await expect(detail.locator(".detail-title")).toHaveText(name);
		await expect(counters).toHaveText(totals.slice(0, 2));
	}
	expect(await counters.evaluateAll(values => values[0].getBoundingClientRect().y === values[1].getBoundingClientRect().y)).toBe(true);
	const detailDownloadIcon = detail.getByRole("button", { name: "Téléchargements", exact: true });
	if (testInfo.project.name === "mobile") {
		await detailDownloadIcon.tap();
	} else {
		await detail.getByRole("button", { name: "Fermer", exact: true }).focus();
		await page.keyboard.press("Tab");
		await expect(detailDownloadIcon).toBeFocused();
	}
	await expectTooltip(detailDownloadIcon, "Téléchargements");
	await page.goto("/#/users/create");
	await expect(detail.getByRole("textbox", { name: "Nom *", exact: true })).toBeVisible();
	await expect(counters).toHaveCount(0);
});

test("administration : erreur de profil avant le montage", coverage(false), async ({ page }) => {
	let requests = 0;
	await page.route("**/api/users/me", route => {
		requests++;
		return route.fulfill({ status: 503 });
	});
	await page.goto("/#/statistics");
	await expect(page).toHaveURL(/#\/movies$/);
	const dialog = page.getByRole("dialog", { name: "ERREUR", exact: true });
	await expect(dialog).toContainText("/api/users/me");
	await dialog.getByRole("button", { name: "OK", exact: true }).click();
	expect(requests).toBe(1);
});

test.describe("lecteur", () => {
	test.use({ httpCredentials: { username: "alice", password: "test-alice" } });
	test("films et compteurs accessibles sans menu administrateur", async ({ page }) => {
		await page.goto("/#/movies");
		const movieTotals = page.waitForResponse(response => new URL(response.url()).pathname === "/api/statistics/movies/72545");
		await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeVisible();
		await expect(page.getByRole("button", { name: "Tout charger", exact: true })).toHaveCount(0);
		await page.getByRole("button", { name: "Film de test 01", exact: true }).click();
		await expect(page.getByRole("button", { name: "Menu", exact: true })).toHaveCount(0);
		const detail = page.locator("#movie-detail");
		await expect(detail.getByRole("heading", { name: "Film de test 01" })).toBeVisible();
		await expect(detail.getByRole("status")).toHaveText("L’accès à TMDB n’est pas configuré.");
		const response = await movieTotals;
		expect(response.status()).toBe(200);
		const { downloads, viewings } = await response.json();
		const numberFormat = new Intl.NumberFormat("fr");
		const statistics = detail.getByRole("group", { name: "Statistiques du film" });
		await expect(statistics.getByRole("button", { name: `Téléchargements · ${numberFormat.format(downloads)}` })).toBeVisible();
		await expect(statistics.getByRole("button", { name: `Visionnages · ${numberFormat.format(viewings)}` })).toBeVisible();
	});

	for (const path of ["statistics", "users/list", "users/create", "users/edit/alice", "users/transfer"]) {
		test(`${path} : accès direct refusé à un compte ordinaire`, coverage(path === "statistics"), async ({ page }) => {
			const reads = [];
			page.on("request", request => {
				const { pathname } = new URL(request.url());
				if (request.resourceType() === "fetch" && (pathname.startsWith("/api/statistics/") || pathname.startsWith("/api/users"))) {
					reads.push(pathname);
				}
			});
			await page.goto(`/#/${path}`);
			await expect(page).toHaveURL(/#\/movies$/);
			await expect(page.getByRole("button", { name: "Film de test 01", exact: true })).toBeVisible();
			await expect(page.getByRole("button", { name: "Menu", exact: true })).toHaveCount(0);
			expect(reads).toEqual(["/api/users/me"]);
		});
	}
});
