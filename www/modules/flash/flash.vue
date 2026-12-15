<script>
import { infosStore } from "../../stores/infos.store.js";

export default {
	inject: ["navigationFocus"],
	data: () => ({ infosStore }),
	computed: {
		title() { return `Filmotheque version: ${infosStore.infos.version}`; },
	},
	created() { this.showFlash(); },
	methods: {
		scrollToAnchor(event) {
			const link = event.target.closest('a[href^="#"]');
			if (!link) { return; }
			const target = event.currentTarget.querySelector(`#${CSS.escape(decodeURIComponent(link.hash.slice(1)))}`);
			if (!target) { return; }
			event.preventDefault();
			target.scrollIntoView({ block: "start" });
		},
		async showFlash() {
			await infosStore.loadInfos();
			if (!infosStore.infos.version) { return; }
			document.title += ` ${infosStore.infos.version} - ${infosStore.infos.number_of_movies} films`;
			const lastVersion = localStorage.getItem("last_version") || "0.0.0";
			if (this.comparedVersion(infosStore.infos.version, lastVersion) > 0 && infosStore.infos.flash) {
				infosStore.showFlash();
			}
			localStorage.setItem("last_version", infosStore.infos.version);
		},
		comparedVersion(version1, version2) {
			const [major1, minor1] = version1.split(".").map(Number);
			const [major2, minor2] = version2.split(".").map(Number);
			if (major1 !== major2) { return major1 > major2 ? 1 : -1; }
			if (minor1 !== minor2) { return minor1 > minor2 ? 1 : -1; }
			return 0;
		},
	},
};
</script>

<template>
	<v-dialog
		:model-value="infosStore.show"
		scrollable max-width="650" :aria-label="title"
		@update:model-value="!$event && infosStore.hideFlash()"
		@after-leave="navigationFocus.focus()"
	>
		<v-card class="flash" :title="title">
			<v-card-text>
				<!-- Le contenu HTML provient du fichier Markdown administré sur le serveur. -->
				<!-- eslint-disable-next-line vue/no-v-html -->
				<div @click="scrollToAnchor" v-html="infosStore.infos.flash" />
				<section class="flash-credits" aria-label="Crédits">
					<a href="https://www.themoviedb.org">
						<img src="./tmdb.svg" alt="The Movie Database" width="44" height="32">
					</a>
					<p>Filmothèque utilise l’API de TMDB sans être approuvée ni certifiée par TMDB.</p>
				</section>
			</v-card-text>
			<v-card-actions><v-spacer /><v-btn @click="infosStore.hideFlash()">OK</v-btn></v-card-actions>
		</v-card>
	</v-dialog>
</template>

<style>
/* Global : carte téléportée. La typographie du titre/texte générés n'a pas de prop équivalente. */
.v-card.flash { background: var(--filmotheque-primary); color: var(--filmotheque-text-light); }
.v-card.flash .v-card-title { font-size: 20px; font-weight: 500; line-height: 26px; letter-spacing: .005em; }
.v-card.flash .v-card-text { font-size: 14px; line-height: 20px; letter-spacing: .01em; }
.v-card.flash a[href] { color: inherit; text-decoration: underline; }
.v-card.flash .v-btn { color: var(--filmotheque-text-light); font-size: 14px; font-weight: bold; letter-spacing: normal; }
.flash-credits {
	display: flex; align-items: center; gap: 8px; margin-top: 12px;
	font-size: 12px; line-height: 16px;
}
.flash-credits a { flex: none; }
.flash-credits img { display: block; }
</style>
