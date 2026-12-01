/* eslint-disable no-sync */

import { createHmac, randomBytes } from "node:crypto";

const emptyTotals = Object.freeze({ downloads: 0, viewings: 0 });
const userUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const dayInMilliseconds = 24 * 60 * 60 * 1000;
const maxTimeout = (2 ** 31) - 1;

export class StatisticsStore {
	#database;
	#viewingWindow;
	#viewingKeySecret = randomBytes(32);
	#viewingExpirations = new Map();
	#viewingCleanup = null;
	#closed = false;

	constructor({ database, configLoader }) {
		this.#database = database;
		const days = configLoader.getValue("statistics.viewingWindowDays");
		this.#viewingWindow = days * dayInMilliseconds;
		if (!Number.isInteger(days) || days < 1 || !Number.isSafeInteger(this.#viewingWindow)) {
			throw new RangeError("statistics.viewingWindowDays doit être un nombre entier positif de jours");
		}
	}

	// eslint-disable-next-line class-methods-use-this, no-empty-function
	async initialize() {}

	getMovieTotals({ tmdbId }) {
		return this.#database.movieTotals.get(tmdbId) ?? emptyTotals;
	}

	getUserTotals({ uuid }) {
		return this.#database.userTotals.get(uuid) ?? emptyTotals;
	}

	getMovieStatistics() {
		return Array.from(this.#database.movies.getRange(), ({ value: movie }) => {
			const { title, themoviedb_id: tmdbId } = movie;
			const { downloads, viewings } = this.getMovieTotals({ tmdbId });
			const total = downloads + viewings;
			return { themoviedb_id: tmdbId, title, downloads, viewings, total };
		});
	}

	getUserStatistics() {
		return Array.from(this.#database.users.getRange(), ({ key: uuid, value: user }) => {
			const { name, pseudo } = user;
			const { downloads, viewings } = this.getUserTotals({ uuid });
			const total = downloads + viewings;
			return { name, pseudo: pseudo || name, downloads, viewings, total };
		});
	}

	close() {
		this.#closed = true;
		clearTimeout(this.#viewingCleanup);
		this.#viewingCleanup = null;
		this.#viewingExpirations.clear();
	}

	#removeExpiredViewings(now) {
		// Les échéances suivent l'ordre des insertions et l'horloge est monotone.
		for (const [ key, expiresAt ] of this.#viewingExpirations) {
			if (expiresAt > now) {
				break;
			}
			this.#viewingExpirations.delete(key);
		}
	}

	#scheduleViewingCleanup() {
		const nextExpiration = this.#viewingExpirations.values().next().value;
		if (this.#viewingCleanup || nextExpiration === undefined) {
			return;
		}
		const remaining = Math.ceil(nextExpiration - performance.now());
		const delay = Math.min(maxTimeout, Math.max(1, remaining));
		this.#viewingCleanup = setTimeout(() => {
			this.#viewingCleanup = null;
			this.#removeExpiredViewings(performance.now());
			this.#scheduleViewingCleanup();
		}, delay).unref();
	}

	recordViewing({ tmdbId, uuid }) {
		return this.#increment({ tmdbId, uuid, counter: "viewings", deduplicate: true });
	}

	/**
	 * @param {{ tmdbId: string, uuid: string, counter: "downloads" | "viewings" }} options
	 */
	increment(options) {
		return this.#increment(options);
	}

	/**
	 * @param {{
	 *   tmdbId: string, uuid: string, counter: "downloads" | "viewings", deduplicate?: boolean
	 * }} options
	 */
	async #increment({ tmdbId, uuid, counter, deduplicate = false }) {
		if (typeof tmdbId !== "string" || !/^[0-9]+$/.test(tmdbId)) {
			throw new TypeError("Invalid TMDB identifier");
		}
		if (typeof uuid !== "string" || !userUuid.test(uuid)) {
			throw new TypeError("Invalid account UUID");
		}
		if (counter !== "downloads" && counter !== "viewings") {
			throw new TypeError("Invalid statistics counter");
		}
		return this.#database.run(async() => {
			let key;
			if (deduplicate) {
				if (this.#closed) {
					throw new Error("Statistics store is closed");
				}
				this.#removeExpiredViewings(performance.now());
				key = createHmac("sha256", this.#viewingKeySecret).update(`${tmdbId}:${uuid}`).digest("hex");
				if (this.#viewingExpirations.has(key)) {
					await this.#database.flush();
					return;
				}
			}
			const { movieTotals, userTotals } = this.#database;
			this.#database.root.transactionSync(() => {
				const movie = this.getMovieTotals({ tmdbId });
				const user = this.getUserTotals({ uuid });
				movieTotals.putSync(tmdbId, { ...movie, [counter]: movie[counter] + 1 });
				userTotals.putSync(uuid, { ...user, [counter]: user[counter] + 1 });
			});
			// Après le commit, même si la confirmation de la durabilité échoue.
			if (key) {
				this.#viewingExpirations.set(key, performance.now() + this.#viewingWindow);
				this.#scheduleViewingCleanup();
			}
			await this.#database.flush();
		});
	}
}
