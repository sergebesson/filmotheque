<script>
import { applicationService } from "../../services/application.service.js";
import { userService } from "../../services/user.service.js";
import { eventBus, eventName } from "../../eventBus.js";
import { infosStore } from "../../stores/infos.store.js";
import { meStore } from "../../stores/me.store.js";

export default {
	data: () => ({ meStore, documentationUrl: applicationService.documentationUrl }),
	async created() {
		// Le dialogue d’erreur est monté ici, même si la garde a déjà chargé le profil.
		const result = await meStore.ensureLoaded();
		if (result?.error) {
			eventBus.emit(eventName.ERROR, {
				message: `Impossible de récupérer les informations de l'api (${userService.meUrl})`, error: result.error,
			});
		}
	},
	methods: {
		logout() {
			const xhr = new window.XMLHttpRequest();
			xhr.addEventListener("loadend", () => window.location.assign("/logout"));
			xhr.open("HEAD", window.location.href, true, "logout", "logout");
			xhr.send(null);
		},
		aPropos() { infosStore.showFlash(); },
	},
};
</script>

<template>
	<div class="profile">
		<v-menu v-if="meStore.name">
			<template #activator="{ props }">
				<v-btn v-bind="props" icon aria-label="Profil"><avatar :name="meStore.name" /></v-btn>
			</template>
			<v-list>
				<v-list-item prepend-icon="exit_to_app" title="déconnexion" @click="logout" />
				<v-divider />
				<v-list-item prepend-icon="api" :href="documentationUrl" target="_blank" title="api" />
				<v-list-item prepend-icon="info" title="à propos" @click="aPropos" />
			</v-list>
		</v-menu>
	</div>
</template>
