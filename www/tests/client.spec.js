import { test as base, expect } from "@playwright/test";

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

for (const scenario of [
	{ previous: "1.9.0", version: "1.10.0", opens: true },
	{ previous: "1.10.0", version: "1.9.0", opens: false },
	{ previous: "2.0.0", version: "10.0.0", opens: true },
	{ previous: "10.0.0", version: "2.0.0", opens: false },
	{ previous: "1.99.0", version: "2.0.0", opens: true },
	{ previous: "1.4.14", version: "1.4.14", opens: false },
	{ previous: "1.4.14", version: "1.4.15", opens: false },
	{ previous: null, version: "1.4.14", opens: true },
	{ previous: "1.9.0", version: "1.10.0", opens: false, flash: "" },
]) {
	test.describe(`flash : ${scenario.previous ?? "première visite"} vers ${scenario.version}${scenario.flash === "" ? " sans contenu" : ""}`, () => {
		test.use({ lastVersion: scenario.previous });
		test("ouverture automatique selon major/minor et persistance", async ({ page }) => {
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
	});
});

test("films : pagination, recherche et chargement complet", async ({ page }, testInfo) => {
	await page.setViewportSize({ ...page.viewportSize(), height: 400 });
	await page.goto("/");
	const list = page.locator(".movie-list .infinite-list");
	const rows = page.locator(".movie-list-item");
	await expect(page.getByText("Film de test 01", { exact: true })).toBeVisible();
	await expect(rows).toHaveCount(6);
	expect(await list.evaluate(el => el.scrollTop)).toBe(0);
	await expect(page.getByText("17 mars 2026", { exact: true })).toBeVisible();
	await expect(page.getByText("Film de test 01.avi - 1 Mio", { exact: true })).toBeVisible();
	await page.screenshot({ path: testInfo.outputPath("movies.png"), animations: "disabled" });
	await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
	await expect(rows).toHaveCount(9);
	await page.getByRole("textbox", { name: "Rechercher...", exact: true }).fill("Film de test 17");
	await expect(rows).toHaveCount(1);
	await expect(page.getByText("Film de test 17", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Vider Rechercher...", exact: true }).click();
	await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toHaveValue("");
	await expect(rows).toHaveCount(6);
	await page.getByRole("textbox", { name: "Rechercher...", exact: true }).fill("Introuvable");
	await expect(page.getByText("Aucun film", { exact: true })).toBeVisible();
	await page.screenshot({ path: testInfo.outputPath("empty.png"), animations: "disabled" });
	await page.getByRole("button", { name: "Tout charger", exact: true }).click();
	await expect(rows).toHaveCount(24);
	await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toHaveValue("");
});

test("films : actions de la liste, téléchargement et fiches", async ({ page, context }, testInfo) => {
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
	const download = actions.getByRole("link", { name: "Télécharger", exact: true });
	const streaming = actions.getByRole("button", { name: "Regarder en streaming", exact: true });
	const tmdb = actions.getByRole("button", { name: "TMDB", exact: true });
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
		await toggle.focus();
		await page.keyboard.press("Enter");
		await expect(download).toBeFocused();
		await page.keyboard.press("Tab");
		await expect(streaming).toBeFocused();
		await page.keyboard.press("Tab");
		await expect(tmdb).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(toggle).toBeFocused();
		await expect(toggle).toHaveAttribute("aria-expanded", "false");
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
		expect((await row.boundingBox()).height).toBe((await shortRow.boundingBox()).height);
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
	await expect(download.locator(".v-icon")).toBeVisible();
	await expect(streaming.locator(".v-icon")).toBeVisible();
	expect(await actions.locator(":scope > :is(a, button, [role='separator'])").evaluateAll(elements =>
		elements.map(element => element.getAttribute("aria-label") ?? element.getAttribute("role"))))
		.toEqual(["Télécharger", "Regarder en streaming", "separator", "TMDB", "AlloCiné", "IMDb"]);
	expect(downloads).toEqual([]);
	const downloading = page.waitForEvent("download");
	await activate(download);
	expect((await downloading).suggestedFilename()).toBe("Film de test 01.avi");
	expect(downloads).toEqual(["http://localhost:4173/api/movies/72545/download"]);
	if (mobile) { await expect(toggle).toHaveAttribute("aria-expanded", "false"); }

	for (const [label, url, target] of [
		["TMDB", "https://www.themoviedb.org/movie/72545?language=fr", "themoviedb"],
		["AlloCiné", "http://www.allocine.fr/film/fichefilm_gen_cfilm=144687.html", "allocine"],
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
	await opener.evaluate(button => button.focus({ preventScroll: true }));
	await page.keyboard.press("Enter");

	const detail = page.getByRole("region", { name: "Film de test 12", exact: true });
	await expect(detail.getByRole("heading", { name: "Film de test 12" })).toBeFocused();
	await expect(detail.getByRole("status")).toHaveText("L’accès à TMDB n’est pas configuré.");
	await expect(detail).toContainText("Film de test 12.avi");
	if (mobile) {
		await expect(list).toBeHidden();
		await expect(search).toBeHidden();
		const listBox = await page.locator(".movie-list").boundingBox();
		expect((await detail.boundingBox()).width).toBe(listBox.width);
	} else {
		await expect(opener).toHaveAttribute("aria-expanded", "true");
		await expect(opener).toHaveCSS("border-left-color", "rgb(139, 69, 19)");
		await expect(page.locator(".movie-list-item-selected")).toContainText("Film de test 12");
		await expect(list).toBeVisible();
		const listBox = await list.boundingBox();
		expect((await detail.boundingBox()).x).toBeGreaterThanOrEqual(listBox.x + listBox.width);
	}

	await page.keyboard.press("Tab");
	await expect(detail.getByRole("link", { name: "Télécharger" })).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(detail.getByRole("button", { name: "Regarder en streaming" })).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(detail.getByRole("button", { name: "Fermer la fiche" })).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(opener).toBeFocused();
	await expect(opener).toHaveAttribute("aria-expanded", "false");
	await expect(detail).toHaveCount(0);
	await expect(search).toHaveValue("Film de test 1");
	expect(await list.evaluate(element => element.scrollTop)).toBe(scrollTop);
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
				french_release: { date: "2026-12-16", mode: "theatrical", certification: "12" },
				genres: ["Aventure", "Mystère"], poster_url: poster,
				synopsis: "Une cartographe revient dans sa vallée natale après la disparition du gardien d’un ancien phare. "
					+ "Dans la brume, des signaux qu’elle seule reconnaît la guident vers une station oubliée. "
					+ "Elle y découvre des cartes annotées par son père, qui signalent des passages effacés des relevés officiels. "
					+ "Avec l’aide d’une ancienne ouvrière du phare, elle suit ces itinéraires et comprend que les habitants se servent des signaux pour rejoindre les hameaux isolés en hiver. "
					+ "Quand une tempête coupe la route principale, les deux femmes doivent rallumer le feu avant la nuit pour guider les secours.",
			} });
		} else if (detailsRequests === 4) {
			await route.fulfill({ json: {
				...baseDetails, french_release: { date: "2026-12-16", mode: "theatrical", certification: null },
			} });
		} else {
			await route.fulfill({ json: { ...baseDetails, year: null } });
		}
	});
	await page.route(poster, route => route.fulfill({
		contentType: "image/svg+xml",
		body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="150"><rect width="100" height="150"/></svg>',
	}));
	await page.route("**/api/movies/72566/viewing", route => route.fulfill({ status: 204 }));
	await page.goto("/#/movies");
	await page.getByRole("textbox", { name: "Rechercher...", exact: true }).fill("Film de test 22");
	const opener = page.getByRole("button", { name: "Film de test 22", exact: true });
	await opener.click();
	const detail = page.locator("#movie-detail");
	try {
		await expect(detail.getByRole("status")).toHaveText("Chargement des informations TMDB…");
		await expect(detail.getByRole("heading", { name: "Film de test 22" })).toBeVisible();
	} finally {
		releaseResponse();
	}
	await expect(detail.getByRole("status")).toHaveText("Les informations TMDB sont temporairement indisponibles.");
	await detail.getByRole("button", { name: "Réessayer" }).click();
	await expect(detail.locator(".movie-detail-facts")).toHaveText("2023");
	const certification = detail.locator(".movie-detail-certification");
	await expect(certification).toHaveCount(0);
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
	await expect(synopsis).toContainText("Une cartographe revient dans sa vallée natale");
	await expect(genres.getByRole("listitem")).toHaveText(["Aventure", "Mystère"]);
	const image = detail.getByRole("img", { name: "Affiche du film « Les Veilleurs de brume »" });
	await expect.poll(() => image.evaluate(img => img.naturalWidth)).toBe(100);
	await expect(detail.getByRole("button", { name: "TMDB", exact: true })).toHaveCount(0);

	const paragraph = synopsis.locator("p");
	await expect(paragraph).toHaveCSS("text-align", "justify");
	const [titleBox, posterBox, factsBox, certificationBox, genresBox, synopsisBox, lines] = await Promise.all([
		heading.boundingBox(), detail.locator(".movie-detail-poster").boundingBox(),
		facts.boundingBox(), certification.boundingBox(),
		genres.boundingBox(), synopsis.boundingBox(),
		paragraph.evaluate(element => {
			const range = document.createRange();
			range.selectNodeContents(element);
			return Array.from(range.getClientRects(), line => ({ top: line.top, right: line.right }));
		}),
	]);
	expect(posterBox.y).toBeGreaterThan(titleBox.y + titleBox.height);
	expect(factsBox.x).toBe(titleBox.x);
	expect(genresBox.x).toBe(factsBox.x);
	expect(certificationBox.y).toBeGreaterThanOrEqual(factsBox.y + factsBox.height);
	expect(genresBox.y).toBeGreaterThanOrEqual(certificationBox.y + certificationBox.height);
	expect(synopsisBox.y).toBeGreaterThan(genresBox.y + genresBox.height);
	expect(synopsisBox.x).toBe(factsBox.x);
	const posterBottom = posterBox.y + posterBox.height;
	const besidePoster = lines.filter(line => line.top < posterBottom);
	if (testInfo.project.name === "desktop") { expect(besidePoster.length).toBeGreaterThan(0); }
	expect(besidePoster.every(line => line.right < posterBox.x)).toBe(true);
	expect(lines.some(line => line.top >= posterBottom && line.right > posterBox.x)).toBe(true);

	const downloading = page.waitForEvent("download");
	await detail.getByRole("link", { name: "Télécharger" }).click();
	expect((await downloading).suggestedFilename()).toBe("Film de test 22.webm");
	const watch = detail.getByRole("button", { name: "Regarder en streaming" });
	await watch.click();
	const player = page.getByRole("dialog", { name: "Film de test 22" });
	await expect(player.locator("video")).toHaveAttribute("src", "/api/movies/72566/stream");
	await player.getByRole("button", { name: "Fermer", exact: true }).click();
	await expect(watch).toBeFocused();
	await expect(detail.getByRole("heading", { name: "Les Veilleurs de brume" })).toBeVisible();
	await detail.getByRole("button", { name: "Fermer la fiche" }).click();
	await opener.click();
	await expect(detail.locator(".movie-detail-facts")).toHaveText("16 décembre 2026 · En salle");
	await expect(certification).toHaveCount(0);
	await detail.getByRole("button", { name: "Fermer la fiche" }).click();
	await opener.click();
	await expect(detail.getByRole("region", { name: "Synopsis" })).toBeVisible();
	await expect(detail.locator(".movie-detail-facts")).toHaveCount(0);
	expect(detailsRequests).toBe(5);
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
		return { dialog, activator: mobile ? menu : watch, downloadRequests, downloads, reopen: async () => {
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

	test("lecture et déplacement dans le WebM", async ({ page }, testInfo) => {
		const viewings = observeViewings(page);
		const { dialog, activator, downloadRequests, downloads, reopen } =
			await openPlayer(page, testInfo, "Film de test 22", "72566");
		const video = dialog.locator("video");
		await expect(video).toBeVisible();
		await expect.poll(() => video.evaluate(element => !element.paused && element.currentTime > 0)).toBe(true);
		const signal = { method: "POST", status: 204, body: {} };
		await expect.poll(() => viewings).toEqual([ signal ]);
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
		await expect(activator).toBeFocused();
		expect(downloadRequests).toEqual([]);
		expect(downloads).toEqual([]);
		expect(viewings).toEqual([ signal ]);
		await reopen();
		await expect.poll(() => viewings).toEqual([ signal, signal ]);
	});

	for (const [title, movieId, extension] of [
		["Film de test 23", "72567", "avi"],
		["Film de test 24", "72568", "mkv"],
	]) {
		test(`message et téléchargement de secours pour le ${extension.toUpperCase()}`, async ({ page }, testInfo) => {
			const viewings = observeViewings(page);
			const { dialog, activator, downloadRequests, downloads } = await openPlayer(page, testInfo, title, movieId);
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
			await expect(activator).toBeFocused();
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
		test("dates sans heure françaises et regroupements", async ({ page }) => {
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
	test(`${list.api} : délai, caractères spéciaux, indicateurs et annulation à la navigation`, async ({ page }) => {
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
		await expect(page.locator(".search .spinner")).toHaveClass(/animated/);
		await expect(page.locator(".infinite-list .spinner")).toHaveClass(/animated/);
		await requests[0].continue();
		await expect(page.getByText(list.empty, { exact: true })).toBeVisible();
		await expect(page.locator(".search .spinner")).not.toHaveClass(/animated/);
		await page.getByRole("button", { name: "Vider Rechercher...", exact: true }).click();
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
	const movie = page.locator(".movie-list-item").first();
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
		await page.screenshot({ path: testInfo.outputPath(hovered ? "hover.png" : "rest.png"), animations: "disabled" });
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
	await page.screenshot({ path: testInfo.outputPath("users-aligned.png"), animations: "disabled" });
	const viewport = page.viewportSize();
	await page.setViewportSize({ ...viewport, height: 230 });
	await expect.poll(() => page.locator(".user-list .infinite-list").evaluate((list) => list.scrollHeight > list.clientHeight)).toBe(true);
	await expectAlignedColumns();
	await page.screenshot({ path: testInfo.outputPath("users-scroll.png"), animations: "disabled" });
	await page.setViewportSize(viewport);
	if (viewport.width > 600) {
		await page.getByRole("listitem").getByText("alice", { exact: true }).click();
		await expect(page.getByLabel("Pseudo", { exact: true })).toHaveValue("Alice");
		await expectAlignedColumns();
		await page.screenshot({ path: testInfo.outputPath("users-detail.png"), animations: "disabled" });
		await page.setViewportSize({ ...viewport, width: 800 });
		await expectAlignedColumns();
		await page.screenshot({ path: testInfo.outputPath("users-tablet-detail.png"), animations: "disabled" });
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
	await firstPage.continue();
	await expect(rows).toHaveCount(6);
	expect(await list.evaluate(el => el.scrollTop)).toBe(0);
	await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
	await expect(rows).toHaveCount(9);
});

test("utilisateurs : validation, création, modification et suppression", async ({ page, request, usersToCleanUp }, testInfo) => {
	const requiredLabels = ["Nom *", "Mot de passe *", "Description *", "Genre *"];
	await page.goto("/#/users/list");
	await expect(page.getByRole("listitem").getByText("alice", { exact: true })).toBeVisible();
	await page.screenshot({ path: testInfo.outputPath("users.png"), animations: "disabled" });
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
	await page.screenshot({ path: testInfo.outputPath("create.png"), animations: "disabled" });
	await page.getByRole("textbox", { name: "Nom *", exact: true }).fill("alice");
	await expect(page.getByText("Le nom d'utilisateur existe déjà", { exact: true })).toBeVisible();
	await password.fill("abc");
	await page.getByRole("button", { name: "Afficher le mot de passe", exact: true }).click();
	await expect(password).toHaveAttribute("type", "text");
	await expect(password).toHaveValue("abc");
	await page.getByRole("button", { name: "Masquer le mot de passe", exact: true }).press("Enter");
	await expect(password).toHaveAttribute("type", "password");
	await expect(password).toHaveValue("abc");
	await expect(page.getByText("Le mot de passe doit contenir au moins 4 caractères")).toBeVisible();
	await page.screenshot({ path: testInfo.outputPath("validation.png"), animations: "disabled" });
	const name = `nouveau-${testInfo.project.name}`;
	usersToCleanUp.push(name);
	await page.getByRole("textbox", { name: "Nom *", exact: true }).fill(name);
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
	await page.screenshot({ path: testInfo.outputPath("password-visible.png"), animations: "disabled" });
	await page.getByRole("button", { name: "Masquer le mot de passe", exact: true }).click();
	await expect(password).toHaveAttribute("type", "password");
	await expect(password).toHaveValue("abcd");
	await page.getByText("* obligatoire", { exact: true }).click();
	await page.screenshot({ path: testInfo.outputPath("edit.png"), animations: "disabled" });
	await page.getByLabel("Description *", { exact: true }).fill("Description modifiée");
	await page.getByRole("button", { name: "Enregistrer" }).click();
	await expect(page.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
	expect((await (await request.get(`/api/users/${name}`)).json()).description).toBe("Description modifiée");
	await expect(page.locator(".v-snackbar")).toContainText(`L'utilisateur '${name}' a été mis à jour`);
	await page.getByRole("button", { name: "Supprimer", exact: true }).click();
	await expect(page.getByRole("dialog", { name: "Confirmer la suppression" })).toBeVisible();
	await page.screenshot({ path: testInfo.outputPath("delete-confirm.png"), animations: "disabled" });
	await page.getByRole("button", { name: "Non", exact: true }).click();
	expect((await request.head(`/api/users/${name}`)).status()).toBe(204);
	await page.getByRole("button", { name: "Supprimer", exact: true }).click();
	await page.getByRole("button", { name: "Oui", exact: true }).click();
	await expect(page).toHaveURL(/\/users\/list$/);
	await expect(page.locator(".v-snackbar")).toContainText(`L'utilisateur '${name}' a été supprimé`);
	expect((await request.head(`/api/users/${name}`)).status()).toBe(404);
});

for (const name of ["cor02-nom", "cor02-Élodie Dupont", "cor02-nom#suffixe", "cor02-nom?option=1", "cor02-nom%23suffixe", "cor02-nom%"]) {
	test(`utilisateurs COR-02 : CRUD et identité exacte pour ${name}`, async ({ page, request, usersToCleanUp }) => {
		const url = `/api/users/${encodeURIComponent(name)}`;
		const witnesses = ["cor02-nom", "cor02-nom#suffixe", "cor02-nom%23suffixe"].filter(other => other !== name);
		usersToCleanUp.push(name, ...witnesses);
		for (const other of witnesses) {
			expect((await request.post("/api/users", { data: {
				name: other, password: "abcd", pseudo: other, description: `Témoin ${other}`, sexe: "F",
			} })).status()).toBe(201);
		}
		expect((await request.head(url)).status()).toBe(404);
		await page.goto("/#/users/create");
		await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeFocused();
		await page.getByLabel("Nom *", { exact: true }).fill(name);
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
		await page.getByLabel("Nom *", { exact: true }).fill(name);
		await expect(page.getByText("Le nom d'utilisateur existe déjà", { exact: true })).toBeVisible();
		page.once("dialog", dialog => dialog.accept());
		await page.getByRole("button", { name: "Fermer", exact: true }).click();
		await expect(page.locator(".user-detail")).toHaveCount(0);
		await page.getByRole("textbox", { name: "Rechercher...", exact: true }).fill(name);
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
		await expect(page.getByLabel("Description *", { exact: true })).toHaveValue(`Création ${name}`);
		await page.getByLabel("Description *", { exact: true }).fill(`Modification ${name}`);
		await expect(page.getByLabel("Description *", { exact: true })).toHaveValue(`Modification ${name}`);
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
	page.once("dialog", (dialog) => dialog.dismiss());
	await page.getByRole("button", { name: "Fermer", exact: true }).click();
	await expect(page).toHaveURL(/\/users\/edit\/alice$/);
	await expect(page.getByLabel("Pseudo", { exact: true })).toHaveValue("Modification à abandonner");
	page.once("dialog", (dialog) => dialog.accept());
	await page.getByRole("button", { name: "Fermer", exact: true }).click();
	await expect(page).toHaveURL(/\/users\/list$/);
	await expect(page.getByRole("button", { name: "Fermer", exact: true })).toHaveCount(0);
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
	await page.screenshot({ path: testInfo.outputPath("navigation.png"), animations: "disabled" });
	await moviesLink.click();
	await expect(page.getByText("Film de test 01", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Menu", exact: true }).click();
	await expect(moviesLink).toHaveCSS("color", "rgb(221, 221, 221)");
	await expect(usersLink).toHaveCSS("color", "rgb(139, 69, 19)");
	await page.screenshot({ path: testInfo.outputPath("navigation-movies.png"), animations: "disabled" });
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
	await page.screenshot({ path: testInfo.outputPath("about.png"), animations: "disabled" });
	const urlBeforeChangelog = page.url();
	const changelog = flash.getByRole("heading", { name: "Changelog", exact: true });
	await expect(changelog).not.toBeInViewport();
	await flash.getByRole("link", { name: "Changelog", exact: true }).click();
	await expect(flash).toBeVisible();
	await expect(changelog).toBeInViewport();
	await expect(page).toHaveURL(urlBeforeChangelog);
	await expect(page.getByRole("button", { name: "OK", exact: true })).toBeInViewport();
	await page.screenshot({ path: testInfo.outputPath("changelog.png"), animations: "disabled" });
	await page.getByRole("button", { name: "OK", exact: true }).click();
	await expect(page.getByText("Film de test 01", { exact: true })).toBeVisible();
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
		await page.screenshot({ path: testInfo.outputPath(`error-${scenario.name}.png`), animations: "disabled" });
		await page.getByRole("button", { name: "OK", exact: true }).click();
		await page.unroute("**/api/movies?**");
		await page.getByRole("textbox", { name: "Rechercher...", exact: true }).fill("Film de test 03");
		await expect(page.getByText("Film de test 03", { exact: true })).toBeVisible();
	}
});

for (const validation of [false, true]) {
	test(`utilisateurs : erreurs du ${validation ? "contrôle du nom" : "chargement du détail"} et récupération`, async ({ page }) => {
		await page.goto("/#/users/list");
		await expect(page.getByRole("listitem").getByText("alice", { exact: true })).toBeVisible();
		await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeFocused();
		for (const scenario of [
			{ response: { status: 500, json: { error_description: "Erreur de test" } }, detail: "500 (Erreur de test)" },
			{ response: { status: 503, contentType: "text/html", body: "<h1>Indisponible</h1>" }, detail: "503" },
			{ detail: "Failed to fetch" },
		]) {
			await page.route("**/api/users/alice", route => scenario.response ? route.fulfill(scenario.response) : route.abort("failed"));
			if (validation) {
				await page.getByRole("link", { name: "Créer un utilisateur" }).click();
				await page.getByRole("textbox", { name: "Nom *", exact: true }).fill("alice");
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
				const name = page.getByRole("textbox", { name: "Nom *", exact: true });
				const existingName = page.waitForResponse("**/api/users/bruno");
				await name.fill("bruno");
				expect((await existingName).status()).toBe(204);
				await expect(page.getByText("Le nom d'utilisateur existe déjà", { exact: true })).toBeVisible();
				const availableName = page.waitForResponse("**/api/users/mod03-disponible");
				await name.fill("mod03-disponible");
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
		await page.goto("/#/users/list");
		await expect(page.getByRole("listitem").getByText("alice", { exact: true })).toBeVisible();
		await expect(page.getByRole("textbox", { name: "Rechercher...", exact: true })).toBeFocused();
		if (operation.type === "created") {
			await page.getByRole("link", { name: "Créer un utilisateur" }).click();
			await page.getByRole("textbox", { name: "Nom *", exact: true }).fill(name);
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
		await page.screenshot({ path: testInfo.outputPath("refresh-failed.png"), animations: "disabled" });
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
		await page.screenshot({ path: testInfo.outputPath("refresh-failed-again.png"), animations: "disabled" });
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
		await page.screenshot({ path: testInfo.outputPath("refresh-recovered.png"), animations: "disabled" });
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
	if (testInfo.project.name === "mobile") {
		await filmDownloadIcon.tap();
	} else {
		await films.getByRole("region").focus();
		await page.keyboard.press("Tab");
		await expect(filmDownloadIcon).toBeFocused();
	}
	await expect(page.getByRole("tooltip").filter({ hasText: "Téléchargements" })).toBeVisible();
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
	await expect(page.getByRole("tooltip").filter({ hasText: "Téléchargements" })).toBeVisible();
	await page.goto("/#/users/create");
	await expect(detail.getByRole("textbox", { name: "Nom *", exact: true })).toBeVisible();
	await expect(counters).toHaveCount(0);
});

test.describe("lecteur", () => {
	test.use({ httpCredentials: { username: "alice", password: "test-alice" } });
	test("films accessibles sans menu administrateur", async ({ page }) => {
		await page.goto("/#/movies");
		await expect(page.getByText("Film de test 01", { exact: true })).toBeVisible();
		await expect(page.getByRole("button", { name: "Menu", exact: true })).toHaveCount(0);
	});

	test("statistiques : accès direct refusé à un compte ordinaire", async ({ page }) => {
		const reads = [];
		page.on("request", read => {
			if (new URL(read.url()).pathname.startsWith("/api/statistics/")) { reads.push(read.url()); }
		});
		await page.goto("/#/statistics");
		await expect(page).toHaveURL(/#\/movies$/);
		await expect(page.getByRole("heading", { name: "Statistiques" })).toHaveCount(0);
		await expect(page.getByRole("button", { name: "Menu", exact: true })).toHaveCount(0);
		expect(reads).toEqual([]);
	});
});
