<script>
import { VAlert, VTab, VTabs, VTabsWindow, VTabsWindowItem } from "vuetify/components";
import { callApiBackend } from "../../common/call-api-backend.js";
import { eventBus, eventName } from "../../eventBus.js";
import { meStore } from "../../stores/me.store.js";
import { userListStore } from "../../stores/user-list.store.js";

const maxFileSize = 100 * 1024;

function showTransferError(message) {
	// Le dialogue commun ne reçoit que le message choisi par l’écran de transfert.
	eventBus.emit(eventName.ERROR, { message });
}

function importErrorMessage(error, accountCount) {
	const { status, data } = error?.response ?? {};
	const { code, entry } = data ?? {};
	const entryLabel = Number.isSafeInteger(entry) && entry > 0 && entry <= accountCount ? `Entrée n° ${entry} : ` : "";
	const unchanged = "Aucun compte n’a été modifié.";

	switch (status === 401 ? "401" : `${status}:${typeof code === "string" ? code : ""}`) {
		case "400:invalid_json":
			return `Le fichier n’est pas un objet JSON lisible. ${unchanged}`;
		case "400:invalid_import":
			return `Le fichier ou le mode d’import ne respecte pas le format de transfert Filmothèque v1. ${unchanged}`;
		case "400:invalid_user":
			return `${entryLabel}Compte invalide. ${unchanged}`;
		case "400:duplicate_login":
			return `${entryLabel}Identifiant déjà présent dans le fichier. ${unchanged}`;
		case "400:no_ordinary_users":
			return `Remplacement refusé : le fichier doit contenir au moins un compte autre que l’administrateur. ${unchanged}`;
		case "413:import_too_large":
			return `Le fichier dépasse la taille maximale de 100 Kio. ${unchanged}`;
		case "415:unsupported_media_type":
			return `Le type ou l’encodage du fichier n’est pas pris en charge. Choisissez un fichier JSON Filmothèque encodé en UTF-8. ${unchanged}`;
		case "401":
			return "Le transfert est réservé à l’administrateur.";
		case "500:import_not_committed":
			return `L’import a échoué. ${unchanged}`;
		case "500:durability_unconfirmed":
			return "La synchronisation sur disque n’a pas pu être confirmée. Les changements peuvent déjà être visibles. Vérifiez la liste des utilisateurs avant toute nouvelle tentative.";
		default:
			return "Impossible de confirmer le résultat de l’import. Vérifiez la liste des utilisateurs avant toute nouvelle tentative.";
	}
}

export default {
	components: { VAlert, VTab, VTabs, VTabsWindow, VTabsWindowItem },
	beforeRouteLeave() { return !this.busy; },
	data: () => ({
		meStore, tab: "export", file: null, accountCount: 0, fileError: "", confirm: false, replace: false, busy: "", result: null,
	}),
	computed: {
		accessState() {
			if (!this.meStore.name) { return "unknown"; }
			return this.meStore.isAdmin === true ? "allowed" : "denied";
		},
		confirmationTitle() {
			return this.replace ? "Confirmer le remplacement" : "Confirmer l’import";
		},
	},
	watch: {
		accessState: {
			immediate: true,
			handler(state) { if (state === "denied") { this.$router.replace({ name: "movies" }); } },
		},
	},
	methods: {
		async download() {
			if (this.busy) { return; }
			this.busy = "export";
			try {
				const { data, headers } = await callApiBackend({
					url: "/api/users/admin/export", download: true, validateStatus: status => status === 200,
				});
				const filename = /^attachment;\s*filename="(filmotheque-utilisateurs-\d{4}-\d{2}-\d{2}\.json)"$/i
					.exec(headers.get("content-disposition"))?.[1];
				if (!filename || !data.size || !/^application\/json(?:\s*;|$)/i.test(data.type)) {
					throw new Error();
				}
				const url = URL.createObjectURL(data);
				const link = Object.assign(document.createElement("a"), { href: url, download: filename });
				try { link.click(); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
			} catch (error) {
				showTransferError(error?.response?.status === 401 ? "Le transfert est réservé à l’administrateur." :
					"Impossible de télécharger le fichier des utilisateurs. Aucun fichier n’a été téléchargé.");
			} finally {
				this.busy = "";
			}
		},
		async selectFile(event) {
			const file = event.target.files[0];
			event.target.value = "";
			if (!file || this.busy) { return; }
			this.file = null;
			this.fileError = "";
			this.result = null;
			if (file.size > maxFileSize) {
				this.fileError = "Le fichier dépasse la taille maximale de 100 Kio.";
				return;
			}
			this.busy = "reading";
			try {
				const data = JSON.parse(await file.text());
				if (data?.format !== "filmotheque-users" || data.version !== 1 || !Array.isArray(data.users) ||
					!data.users.every(user => typeof user?.name === "string")) { throw new Error(); }
				this.file = file;
				this.accountCount = data.users.length;
			} catch {
				this.fileError = "Fichier illisible ou invalide. Choisissez un JSON exporté par Filmothèque.";
			} finally {
				this.busy = "";
			}
		},
		openConfirmation(replace) {
			this.replace = replace;
			this.confirm = true;
		},
		async importUsers() {
			if (this.busy || !this.confirm || !this.file) { return; }
			const { replace } = this;
			this.busy = replace ? "replace" : "add";
			this.confirm = false;

			try {
				const { data } = await callApiBackend({
					method: "post", url: "/api/users/admin/import", jsonFile: this.file,
					params: replace ? { mode: "replace" } : {},
				});

				const { number_imported: imported, number_skipped: skipped, number_removed: removed } = data ?? {};
				const counts = replace ? [imported, removed] : [imported, skipped];
				if (!counts.every(count => Number.isInteger(count) && count >= 0) ||
					(replace ? imported === 0 || imported > this.accountCount : imported + skipped !== this.accountCount)) {
					throw new Error();
				}
				this.result = { imported, skipped, removed, replace };
			} catch (error) {
				showTransferError(importErrorMessage(error, this.accountCount));
			} finally {
				userListStore.invalidate();
				this.file = null;
				this.busy = "";
			}
		},
	},
};
</script>

<template>
	<section v-if="accessState === 'allowed'" class="user-transfer" aria-label="Import / export des utilisateurs">
		<v-tabs v-model="tab" color="primary" aria-label="Transfert des utilisateurs">
			<v-tab value="export" :disabled="!!busy" prepend-icon="download">Exporter</v-tab>
			<v-tab value="import" :disabled="!!busy" prepend-icon="upload">Importer</v-tab>
		</v-tabs>
		<v-divider />
		<v-tabs-window v-model="tab">
			<v-tabs-window-item value="export" class="transfer-panel">
				<h1>Exporter les utilisateurs</h1>
				<p>Téléchargez tous les comptes, actifs et inactifs, dans un fichier JSON. Les films ne sont pas inclus.</p>
				<v-alert variant="tonal" type="warning" title="Fichier confidentiel">
					Le JSON contient les mots de passe en clair. Utilisez HTTPS hors développement local et conservez le fichier sur un support privé chiffré.
				</v-alert>
				<v-btn color="primary" variant="flat" prepend-icon="download" :disabled="!!busy" :loading="busy === 'export'" @click="download">
					Télécharger le JSON
				</v-btn>
			</v-tabs-window-item>
			<v-tabs-window-item value="import" class="transfer-panel">
				<h1>Importer des utilisateurs</h1>
				<p>Choisissez un fichier JSON exporté par Filmothèque (100 Kio maximum).</p>
				<p>Par défaut, seuls les comptes manquants sont ajoutés. Aucun compte existant n’est modifié.</p>
				<p v-if="file" class="selected-file"><strong>{{ file.name }}</strong><br>{{ accountCount }} compte(s) dans le fichier</p>
				<v-alert v-if="fileError" variant="tonal" type="error" role="alert">{{ fileError }}</v-alert>
				<v-alert v-if="result" variant="tonal" type="success" :title="result.replace ? 'Remplacement terminé' : 'Import terminé'" role="status">
					<template v-if="result.replace">Comptes retirés : {{ result.removed }} · Comptes importés : {{ result.imported }}</template>
					<template v-else>Comptes ajoutés : {{ result.imported }} · Comptes ignorés : {{ result.skipped }}</template>
				</v-alert>
				<input ref="filePicker" type="file" accept=".json,application/json" hidden :disabled="!!busy" @change="selectFile">
				<div class="transfer-actions">
					<v-btn variant="outlined" :disabled="!!busy" :loading="busy === 'reading'" @click="$refs.filePicker.click()">
						{{ file ? 'Changer de fichier' : 'Choisir un fichier' }}
					</v-btn>
					<v-btn color="primary" variant="flat" :disabled="!file || !!busy" :loading="busy === 'add'" @click="openConfirmation(false)">
						Importer les comptes
					</v-btn>
					<v-btn color="error" variant="outlined" :disabled="!file || !!busy" :loading="busy === 'replace'" @click="openConfirmation(true)">
						Remplacer les comptes
					</v-btn>
				</div>
			</v-tabs-window-item>
		</v-tabs-window>
		<v-dialog v-model="confirm" max-width="500" :aria-label="confirmationTitle">
			<v-card :title="confirmationTitle">
				<v-card-text class="selected-file">
					<strong>{{ file?.name }}</strong> contient {{ accountCount }} compte(s).
					<template v-if="replace">
						<p>Les comptes ordinaires absents du fichier seront supprimés et ceux de même login seront remplacés. L’administrateur de destination et les films seront conservés.</p>
						<p><strong>Exportez d’abord les comptes de destination.</strong></p>
					</template>
					<template v-else> Seuls les comptes dont le login est absent seront ajoutés.</template>
				</v-card-text>
				<v-card-actions>
					<v-spacer />
					<v-btn @click="confirm = false">Annuler</v-btn>
					<v-btn :color="replace ? 'error' : 'primary'" variant="flat" @click="importUsers">{{ confirmationTitle }}</v-btn>
				</v-card-actions>
			</v-card>
		</v-dialog>
	</section>
</template>

<style scoped>
.user-transfer { flex: 1; min-height: 0; overflow: auto; }
.transfer-panel { max-width: 740px; padding: 20px 16px; }
.transfer-panel > * + * { margin-top: 12px; }
.selected-file { overflow-wrap: anywhere; }
.transfer-actions { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
