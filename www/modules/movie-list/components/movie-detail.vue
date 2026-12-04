<script>
import { callApiBackend } from "../../../common/call-api-backend.js";
import MovieListActions from "./movie-list-actions.vue";

const releaseDateFormat = new Intl.DateTimeFormat("fr-FR", {
	day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});
const releaseLabels = {
	premiere: "Avant-première",
	limited_theatrical: "En salle (sortie limitée)",
	theatrical: "En salle",
	digital: "VOD",
	physical: "DVD / Blu-ray",
	television: "À la télévision",
};
const frenchCertificationLabels = new Map([
	[ "TP", "Tous publics" ],
	[ "U", "Tous publics" ],
	[ "10", "Déconseillé aux moins de 10 ans" ],
	[ "12", "Interdit aux −12 ans" ],
	[ "16", "Interdit aux −16 ans" ],
	[ "18", "Interdit aux −18 ans" ],
]);
const usCertificationExplanations = new Map([
	[ "G", "Tous les âges sont admis." ],
	[ "PG", "Un avis parental est conseillé. Certains passages peuvent ne pas convenir aux enfants." ],
	[ "PG-13", "La vigilance des parents est fortement conseillée. Certains passages peuvent ne pas convenir aux moins de 13 ans." ],
	[ "R", "En salle, les moins de 17 ans doivent être accompagnés d’un parent ou d’un adulte responsable." ],
	[ "NC-17", "En salle, l’entrée est réservée aux personnes de 18 ans et plus." ],
]);

export default {
	components: { MovieListActions },
	props: { movie: { type: Object, required: true } },
	emits: ["close", "watch-movie"],
	data: () => ({ details: null, errorCode: null, posterFailed: false, certificationHelpOpen: false }),
	computed: {
		title() { return this.details?.title || this.movie.title; },
		frenchCertification() {
			return frenchCertificationLabels.get(this.details?.french_release?.certification);
		},
		usCertificationExplanation() {
			return usCertificationExplanations.get(this.details?.us_certification);
		},
		facts() {
			const release = this.details?.french_release;
			const releaseInfo = release
				? `${releaseDateFormat.format(new Date(release.date))} · ${releaseLabels[release.mode]}`
				: this.details?.year;
			const minutes = this.details?.runtime_minutes;
			const duration = minutes >= 60
				? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`
				: minutes && `${minutes} min`;
			return [releaseInfo, duration].filter(Boolean).join(" · ");
		},
		notice() {
			switch (this.errorCode) {
				case null: return "Chargement des informations TMDB…";
				case "tmdb_not_configured": return "L’accès à TMDB n’est pas configuré.";
				case "tmdb_movie_not_found": return "Ce film est introuvable sur TMDB.";
				case "movie_not_found": return "Ce film est introuvable dans le catalogue.";
				default: return "Les informations TMDB sont temporairement indisponibles.";
			}
		},
		canRetry() { return ["tmdb_request_failed", "tmdb_timeout"].includes(this.errorCode); },
	},
	created() { void this.loadDetails(); },
	methods: {
		focusTitle() { this.$refs.title.focus({ preventScroll: true }); },
		async loadDetails() {
			this.errorCode = null;
			this.posterFailed = false;
			try {
				const { data } = await callApiBackend({ url: `/api/movies/${this.movie._id}/details` });
				this.details = data;
			} catch (error) {
				this.errorCode = error.response?.data?.code ?? "tmdb_request_failed";
			}
		},
		retry() {
			this.focusTitle();
			void this.loadDetails();
		},
	},
};
</script>

<template>
	<section id="movie-detail" class="movie-detail" aria-labelledby="movie-detail-title">
		<header class="movie-detail-header">
			<div class="movie-detail-toolbar">
				<h2 id="movie-detail-title" ref="title" tabindex="-1">{{ title }}</h2>
				<div class="movie-detail-controls">
					<movie-list-actions :movie="movie" media-only @watch-movie="$emit('watch-movie', movie, $event)" />
					<v-btn icon size="44" aria-label="Fermer la fiche" @click="$emit('close')">
						<v-icon icon="close" />
						<v-tooltip activator="parent" :open-delay="500">Fermer la fiche</v-tooltip>
					</v-btn>
				</div>
			</div>
		</header>
		<div class="movie-detail-content">
			<template v-if="details">
				<div class="movie-detail-information">
					<div class="movie-detail-poster">
						<img
							v-if="details.poster_url && !posterFailed" :src="details.poster_url"
							:alt="`Affiche du film « ${title} »`" @error="posterFailed = true"
						>
						<span v-else>Affiche indisponible</span>
					</div>
					<p v-if="facts" class="movie-detail-facts">{{ facts }}</p>
					<p v-if="frenchCertification" class="movie-detail-certification">{{ frenchCertification }}</p>
					<p v-else-if="usCertificationExplanation" class="movie-detail-certification">
						<v-tooltip
							v-model="certificationHelpOpen" location="bottom start" :max-width="260"
							:close-delay="150" interactive
						>
							<template #activator="{ props: activatorProps }">
								<button
									v-bind="activatorProps" class="movie-detail-certification-help" type="button"
									@click="certificationHelpOpen = true" @keydown.esc.stop="certificationHelpOpen = false"
								>
									{{ details.us_certification }} (US)
								</button>
							</template>
							{{ usCertificationExplanation }}
						</v-tooltip>
					</p>
					<ul v-if="details.genres.length" class="movie-detail-genres" aria-label="Genres">
						<li v-for="genre in details.genres" :key="genre">{{ genre }}</li>
					</ul>
					<section class="movie-detail-synopsis" aria-labelledby="movie-detail-synopsis">
						<h3 id="movie-detail-synopsis">Synopsis</h3>
						<p>{{ details.synopsis || "Synopsis indisponible." }}</p>
					</section>
				</div>
				<p class="movie-detail-source">Informations cinéma · TMDB</p>
			</template>
			<template v-else>
				<p class="movie-detail-notice" role="status">{{ notice }}</p>
				<v-btn v-if="canRetry" height="44" @click="retry">Réessayer</v-btn>
				<p v-if="errorCode" class="movie-detail-file">{{ movie.file_name }}</p>
			</template>
		</div>
	</section>
</template>

<style>
.movie-detail {
	--movie-detail-border: #e6ddd6;
	--movie-detail-wash: #faf6f2;
	min-width: 0;
	min-height: 0;
	margin: 5px 5px 0;
	overflow-y: auto;
	border: 1px solid var(--movie-detail-border);
	border-radius: 8px 8px 0 0;
	box-shadow: 0 2px 6px #3e271414;
	color: #29211c;
	background: rgb(var(--v-theme-surface));
	font-size: 15px;
	line-height: 1.5;
}
.movie-detail-header { padding: 8px 8px 6px 16px; }
.movie-detail-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.movie-detail-toolbar h2 { margin: 0; font-size: 1.55rem; line-height: 1.2; font-weight: 600; color: var(--filmotheque-primary); overflow-wrap: anywhere; }
.movie-detail-controls { display: flex; align-items: center; flex: none; color: var(--filmotheque-primary); }
.movie-detail-controls .movie-list-actions { gap: 0; }
.movie-detail-facts { margin: 0; color: #62554d; }
.movie-detail-certification {
	margin: 2px 0 7px;
	color: var(--filmotheque-primary);
	font-size: .875rem;
}
.movie-detail-certification-help {
	appearance: none;
	min-height: 24px;
	padding: 0;
	border: 0;
	background: transparent;
	color: inherit;
	font: inherit;
	cursor: pointer;
	text-decoration: underline dotted;
	text-underline-offset: .17em;
	white-space: nowrap;
}
.movie-detail-certification-help:focus-visible {
	outline: 2px solid currentColor;
	outline-offset: 2px;
}
.movie-detail-genres { display: flex; flex-wrap: wrap; gap: 4px 6px; margin: 6px 0 0; padding: 0; list-style: none; }
.movie-detail-genres li { padding: 2px 8px; border-radius: 5px; background: var(--movie-detail-wash); font-size: .875rem; overflow-wrap: anywhere; }
.movie-detail-content { padding: 0 16px 16px; }
.movie-detail-information { display: flow-root; }
.movie-detail-synopsis { margin-top: 12px; }
.movie-detail-synopsis h3 { margin: 0; font-size: 1rem; }
.movie-detail-synopsis p { margin: 6px 0 0; overflow-wrap: anywhere; text-align: justify; hyphens: auto; }
.movie-detail-poster {
	float: right;
	width: clamp(88px, 31%, 145px);
	margin: 0 0 8px 14px;
	display: grid;
	place-items: center;
	aspect-ratio: 2 / 3;
	overflow: hidden;
	border: 1px solid var(--movie-detail-border);
	border-radius: 6px;
	background: var(--movie-detail-wash);
	color: #62554d;
	text-align: center;
	font-size: .8rem;
}
.movie-detail-poster img { width: 100%; height: 100%; object-fit: cover; }
.movie-detail-notice { padding: 10px 12px; border: 1px solid var(--movie-detail-border); border-radius: 6px; background: var(--movie-detail-wash); }
.movie-detail-source, .movie-detail-file { margin-top: 14px; color: #62554d; font-size: .8rem; overflow-wrap: anywhere; }
@media (max-width: 600px) {
	.movie-detail { margin: 0; border: 0; border-radius: 0; box-shadow: none; }
	.movie-detail-header { position: sticky; top: 0; z-index: 1; background: rgb(var(--v-theme-surface)); }
}
</style>
