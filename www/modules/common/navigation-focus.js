export function navigationFocus() {
	return {
		/** @type {HTMLInputElement | null} */
		search: null,
		/** @type {HTMLElement | null} */
		detail: null,

		get searchVisible() {
			return Boolean(this.search?.getClientRects().length);
		},

		focus() {
			const target = this.searchVisible ? this.search : this.detail;
			target?.focus({ preventScroll: true });
		},
	};
}
