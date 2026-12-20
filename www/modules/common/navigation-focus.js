// @ts-check
export function navigationFocus() {
	return {
		/** @type {HTMLInputElement | null} */
		search: null,
		/** @type {HTMLElement | null} */
		detail: null,

		get searchVisible() {
			return Boolean(this.search?.getClientRects().length);
		},

		get detailOnly() {
			return Boolean(this.detail) && !this.searchVisible;
		},

		/** @param {EventTarget | null} target */
		getTarget(target) {
			if (!(target instanceof Element)) { return null; }
			if (target === this.search) { return "search"; }
			// Sur mobile, la fermeture du clavier peut rendre le focus au document.
			if (target === document.body) { return this.detailOnly ? "detail" : null; }
			if (target.matches(".movie-list-item-text")) { return "title"; }
			if (target.closest("#movie-detail")) { return "detail"; }
			return null;
		},

		focus() {
			const target = this.searchVisible ? this.search : this.detail;
			target?.focus({ preventScroll: true });
		},
	};
}
