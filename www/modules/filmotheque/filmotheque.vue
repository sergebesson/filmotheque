<script>
import { meStore } from "../../stores/me.store.js";
import { navigationFocus } from "../common/navigation-focus.js";
import Loader from "../loader/loader.vue";
import ErrorDialog from "../error/error.vue";
import Flash from "../flash/flash.vue";
import Navigation from "../navigation/navigation.vue";
import Profile from "../profile/profile.vue";

// Sur le catalogue, Profile charge le profil en parallèle des films.
// Sur une route administrative, le routeur a déjà attendu le profil.
export default {
	components: { Loader, ErrorDialog, Flash, Navigation, Profile },
	provide() { return { navigationFocus: navigationFocus() }; },
	data: () => ({ meStore }),
};
</script>

<template>
	<v-app class="filmotheque">
		<loader v-if="!meStore.name" />
		<error-dialog />
		<flash />
		<div v-show="meStore.name" class="content">
			<div class="elevation-10">
				<header class="header">
					<navigation v-if="meStore.isAdmin" />
					<router-view name="tools-bar" />
					<profile />
				</header>
				<router-view name="main" />
			</div>
		</div>
	</v-app>
</template>

<style>
/* Palette globale, disponible avant le montage (loader) et dans les overlays téléportés.
 * app.js utilise aussi ces couleurs pour construire le thème Vuetify. */
:root {
	--filmotheque-primary: #8b4513;
	--filmotheque-error: #ff5252;
	--filmotheque-over-background: rgba(var(--v-theme-primary), .2);
	--filmotheque-text-light: #dddddd;
	--filmotheque-text-muted: #0009;
}

/* Cadre global et composants partagés entre les routes ; pas de styles administratifs ici. */
* { scrollbar-width: thin; }
html, body, #filmotheque { height: 100%; overflow: hidden; }
.filmotheque { height: 100%; color: var(--filmotheque-primary); }
/* Le wrap interne de VApp doit pouvoir rétrécir pour laisser défiler les listes, pas la page. */
.filmotheque .v-application__wrap { min-height: 0; height: 100%; }
.filmotheque .content { padding: 20px; height: 100%; background: white; }
.filmotheque .content > div { height: 100%; display: flex; flex-direction: column; min-width: 210px; box-shadow: 0 6px 6px -3px #0003, 0 10px 14px 1px #00000024, 0 4px 18px 3px #0000001f; }
.filmotheque .header { display: flex; align-items: center; gap: 10px; padding: 0 16px; min-height: 76px; color: var(--filmotheque-text-muted); }
.filmotheque .header > .tools-bar { flex: 1; min-width: 0; }
.filmotheque .header > .profile { margin-left: 6px; }
.filmotheque .tools-bar { display: flex; align-items: center; }
.filmotheque .tools-bar-flex1 { flex: 1; min-width: 0; }
/* VBtn n'expose pas de props pour la casse et l'approche typographique historiques. */
.filmotheque .v-btn { text-transform: none; letter-spacing: normal; }
/* contentClass de VDialog : global pour la téléportation, limité aux dialogues de l'application.
 * Le titre généré par VCard n'expose pas ces réglages de retour à la ligne, padding et séparateur. */
.filmotheque-dialog .v-card-title { white-space: normal; padding: 12px 24px; border-bottom: 1px solid var(--filmotheque-text-light); }
.list-subheader { padding: 0 16px; min-height: 20px; font-size: 14px; color: var(--filmotheque-text-muted); }
</style>
