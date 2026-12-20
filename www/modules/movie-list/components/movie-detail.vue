<script>
import { eventBus, eventName } from "../../../eventBus.js";
import { statisticsService } from "../../../services/statistics.service.js";
import { movieListStore } from "../../../stores/movie-list.store.js";
import { movieService } from "../../../services/movie.service.js";
import { counters, formatCount } from "../../statistics/counters.js";
import MovieListActions from "./movie-list-actions.vue";

const releaseDateFormat = new Intl.DateTimeFormat("fr-FR", {
	day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});
const countryNames = new Intl.DisplayNames("fr-FR", { type: "region", fallback: "none" });
const countryListFormat = new Intl.ListFormat("fr-FR");
const ratingFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const voteCountFormat = new Intl.NumberFormat("fr-FR");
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

function comparableTitle(title) {
	return title.normalize().replace(/\s+/gu, "").toLowerCase();
}

export default {
	components: { MovieListActions },
	inject: ["navigationFocus"],
	data: () => ({
		movieListStore,
		details: null, errorCode: null, posterFailed: false, certificationHelpOpen: false, trailerOpen: false,
		swipeStart: null, statistics: null, counters,
		controller: new AbortController(),
	}),
	computed: {
		movie() { return movieListStore.state.selectedMovie; },
		title() { return this.details?.title || this.movie.title; },
		originalTitle() {
			const original = this.details?.original_title;
			return original && comparableTitle(original) !== comparableTitle(this.title) ? original : null;
		},
		originCountries() {
			const names = (this.details?.origin_country ?? []).map(code => countryNames.of(code)).filter(Boolean);
			return countryListFormat.format(names);
		},
		frenchCertification() {
			return frenchCertificationLabels.get(this.details?.french_release?.certification);
		},
		usCertificationExplanation() {
			return usCertificationExplanations.get(this.details?.us_certification);
		},
		rating() {
			const { vote_average: average, vote_count: count } = this.details ?? {};
			if (average == null || !(count > 0)) { return null; }
			const tenths = Math.round(average * 10);
			return {
				score: ratingFormat.format(tenths / 10),
				votes: `${voteCountFormat.format(count)} ${count === 1 ? "vote" : "votes"}`,
				segments: Array.from({ length: 10 }, (_, index) => Math.min(10, Math.max(0, tenths - index * 10)) * 10),
			};
		},
		trailer() {
			const watchUrl = this.details?.trailer_url;
			if (typeof watchUrl !== "string") { return null; }
			const youtube = /^https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})$/.exec(watchUrl);
			if (youtube) {
				return { watchUrl, provider: "YouTube", playerUrl: `https://www.youtube.com/embed/${youtube[1]}?autoplay=1` };
			}
			const vimeo = /^https:\/\/vimeo\.com\/([1-9]\d*)$/.exec(watchUrl);
			return vimeo ? { watchUrl, provider: "Vimeo", playerUrl: `https://player.vimeo.com/video/${vimeo[1]}?autoplay=1` } : null;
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
				case "tmdb_request_failed":
				case "tmdb_timeout": return "Les informations TMDB sont temporairement indisponibles.";
				default: return null;
			}
		},
		canRetry() { return ["tmdb_request_failed", "tmdb_timeout"].includes(this.errorCode); },
	},
	created() {
		void this.loadDetails();
		void this.loadStatistics();
	},
	mounted() { this.navigationFocus.detail = this.$refs.title; },
	beforeUnmount() {
		this.controller.abort();
		this.navigationFocus.detail = null;
	},
	methods: {
		formatCount,
		closeCertificationHelpByKey(event) {
			if (!this.certificationHelpOpen) { return; }
			event.stopPropagation();
			this.certificationHelpOpen = false;
		},
		startSwipe(event) {
			this.swipeStart = event.touches.length === 1 ? event.touches[0] : null;
		},
		endSwipe(event) {
			const start = this.swipeStart;
			this.swipeStart = null;
			if (!start || event.touches.length !== 0) { return; }
			const end = event.changedTouches[0];
			if (end.identifier !== start.identifier) { return; }
			const dx = end.clientX - start.clientX;
			const dy = end.clientY - start.clientY;
			if (Math.abs(dx) < 50 || Math.abs(dx) < 1.5 * Math.abs(dy)) { return; }
			if (event.cancelable) { event.preventDefault(); }
			if (dx < 0) { movieListStore.nextSelectedMovie(); }
			else { movieListStore.prevSelectedMovie(); }
		},
		async loadDetails() {
			this.errorCode = null;
			this.posterFailed = false;
			try {
				this.details = await movieService.getDetails(this.movie._id, this.controller.signal);
			} catch (error) {
				if (this.controller.signal.aborted) { return; }
				this.errorCode = error.response?.data?.code ?? "unknown";
				if (this.notice) { return; }
				const message = this.errorCode === "movie_not_found"
					? "Ce film est introuvable dans le catalogue."
					: "Impossible de récupérer les informations du film";
				eventBus.emit(eventName.ERROR, { message, error });
			}
		},
		async loadStatistics() {
			try {
				this.statistics = await statisticsService.getMovieStatistics(this.movie._id, this.controller.signal);
			} catch (error) {
				if (this.controller.signal.aborted) { return; }
				eventBus.emit(eventName.ERROR, { message: "Impossible de récupérer les statistiques du film", error });
			}
		},
		retry() {
			this.navigationFocus.focus();
			void this.loadDetails();
		},
	},
};
</script>

<template>
	<section
		id="movie-detail" class="movie-detail" aria-labelledby="movie-detail-title" tabindex="-1"
		@touchstart.passive="startSwipe" @touchend="endSwipe" @touchcancel.passive="swipeStart = null"
	>
		<header class="movie-detail-header">
			<div class="movie-detail-toolbar">
				<h2 id="movie-detail-title" ref="title" tabindex="-1">{{ title }}</h2>
				<div class="movie-detail-controls">
					<movie-list-actions :movie="movie" media-only />
					<v-btn icon size="44" aria-label="Fermer la fiche" @click="movieListStore.closeDetail()">
						<v-icon icon="close" />
						<v-tooltip activator="parent" :open-delay="500">Fermer la fiche</v-tooltip>
					</v-btn>
				</div>
			</div>
			<div v-if="originalTitle || statistics" class="movie-detail-meta">
				<p v-if="originalTitle" class="movie-detail-original-title">Titre original · <i>{{ originalTitle }}</i></p>
				<div v-if="statistics" class="movie-detail-statistics" role="group" aria-label="Statistiques du film">
					<v-tooltip v-for="counter in counters" :key="counter.key" location="bottom" open-on-focus open-on-click>
						<template #activator="{ props: activatorProps }">
							<button
								v-bind="activatorProps" class="movie-detail-counter" type="button"
								:aria-label="`${counter.label} · ${formatCount(statistics[counter.key])}`"
							>
								<v-icon size="16" :icon="counter.icon" aria-hidden="true" />
								{{ formatCount(statistics[counter.key]) }}
							</button>
						</template>
						{{ counter.label }}
					</v-tooltip>
				</div>
			</div>
		</header>
		<div class="movie-detail-content">
			<template v-if="details">
				<div class="movie-detail-information">
					<div class="movie-detail-poster-column">
						<div v-if="rating" class="movie-detail-rating" role="group" aria-label="Note moyenne TMDB">
							<span class="movie-detail-rating-value"><strong>{{ rating.score }}</strong> / 10</span>
							<span class="movie-detail-rating-gauge" aria-hidden="true">
								<span
									v-for="(fill, index) in rating.segments" :key="index"
									:style="{ '--movie-detail-rating-fill': `${fill}%` }"
								></span>
							</span>
							<span class="movie-detail-rating-votes">{{ rating.votes }}</span>
						</div>
						<v-dialog v-model="trailerOpen" max-width="800" scrollable :aria-label="`Bande-annonce · ${title}`">
							<template #activator="{ props: activatorProps }">
								<component
									:is="trailer ? 'button' : 'div'" v-bind="trailer ? activatorProps : {}"
									:type="trailer ? 'button' : null" :aria-label="trailer ? 'Bande-annonce en français' : null"
									class="movie-detail-poster"
									:class="{ 'movie-detail-poster-unavailable': !details.poster_url || posterFailed }"
								>
									<img
										v-if="details.poster_url && !posterFailed" :src="details.poster_url"
										:alt="`Affiche du film « ${title} »`" @error="posterFailed = true"
									>
									<span v-else>Affiche indisponible</span>
									<span v-if="trailer" class="movie-detail-trailer" aria-hidden="true">
										<span class="movie-detail-trailer-play"><v-icon icon="play_arrow" size="23" /></span>
										<span class="movie-detail-trailer-label">Bande-annonce<br>en français</span>
										<span class="movie-detail-trailer-caption">▶ Bande-annonce</span>
									</span>
								</component>
							</template>
							<v-card v-if="trailer" :title="`Bande-annonce · ${title}`">
								<v-card-text class="movie-detail-trailer-player-content">
									<iframe
										v-if="trailerOpen" class="movie-detail-trailer-player" :src="trailer.playerUrl"
										:title="`Bande-annonce en français de « ${title} »`"
										allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen
										referrerpolicy="strict-origin-when-cross-origin"
									></iframe>
								</v-card-text>
								<v-card-actions class="movie-detail-trailer-player-actions">
									<v-btn
										:href="trailer.watchUrl" :aria-label="`Ouvrir sur ${trailer.provider} (nouvel onglet)`"
										target="_blank" rel="noopener noreferrer" color="primary" height="44"
									>
										Ouvrir sur {{ trailer.provider }}
									</v-btn>
									<v-btn height="44" @click="trailerOpen = false">Fermer</v-btn>
								</v-card-actions>
							</v-card>
						</v-dialog>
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
									@click="certificationHelpOpen = true" @keydown.esc="closeCertificationHelpByKey"
								>
									{{ details.us_certification }} (US)
								</button>
							</template>
							{{ usCertificationExplanation }}
						</v-tooltip>
					</p>
					<p v-if="originCountries" class="movie-detail-origin"><strong>Pays d’origine</strong> · {{ originCountries }}</p>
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
				<p v-if="notice" class="movie-detail-notice" role="status">{{ notice }}</p>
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
	touch-action: pan-y pinch-zoom;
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
.movie-detail-toolbar h2:focus { outline: none; }
.movie-detail-controls { display: flex; align-items: center; flex: none; color: var(--filmotheque-primary); }
.movie-detail-controls .movie-list-actions { gap: 0; }
.movie-detail-meta { display: flex; align-items: center; gap: 8px; padding-inline-end: 8px; }
.movie-detail-original-title, .movie-detail-origin {
	color: #62554d;
	font-size: .875rem;
	overflow-wrap: anywhere;
}
.movie-detail-original-title { min-width: 0; margin: 2px 0 0; }
.movie-detail-statistics {
	display: flex;
	flex: none;
	gap: 8px;
	margin-inline-start: auto;
	color: #62554d;
	font-size: .8125rem;
	font-variant-numeric: tabular-nums;
}
.movie-detail-counter {
	appearance: none;
	display: inline-flex;
	align-items: center;
	gap: 4px;
	min-height: 28px;
	padding: 0 4px;
	border: 0;
	border-radius: 4px;
	background: transparent;
	white-space: nowrap;
}
.movie-detail-counter:hover { background: var(--movie-detail-wash); }
.movie-detail-counter:focus-visible { outline: 2px solid var(--filmotheque-primary); }
.movie-detail-counter .v-icon { color: var(--filmotheque-primary); }
.movie-detail-origin { margin: 2px 0 7px; }
.movie-detail-origin strong { color: #29211c; font-weight: 500; }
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
.movie-detail-poster-column {
	float: right;
	width: clamp(88px, 31%, 145px);
	margin: 0 0 8px 14px;
}
.movie-detail-rating {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 4px;
	margin-bottom: 7px;
	padding: 2px 5px 0;
	color: #62554d;
	font-size: .75rem;
	line-height: 1.1;
	text-align: center;
	font-variant-numeric: tabular-nums;
}
.movie-detail-rating-value strong { color: #29211c; font-size: 1rem; font-weight: 600; }
.movie-detail-rating-gauge {
	display: grid;
	grid-template-columns: repeat(10, minmax(0, 1fr));
	gap: 2px;
	width: min(100%, 112px);
	height: 5px;
}
.movie-detail-rating-gauge span {
	border-radius: 1px;
	background: linear-gradient(90deg, var(--filmotheque-primary) var(--movie-detail-rating-fill), #e6ddd6 var(--movie-detail-rating-fill));
}
.movie-detail-rating-votes {
	max-width: 100%;
	font-size: .6875rem;
	line-height: 1.3;
	overflow-wrap: anywhere;
}
.movie-detail-poster {
	position: relative;
	display: grid;
	place-items: center;
	width: 100%;
	aspect-ratio: 2 / 3;
	overflow: hidden;
	padding: 0;
	border: 1px solid var(--movie-detail-border);
	border-radius: 6px;
	background: var(--movie-detail-wash);
	color: #62554d;
	text-align: center;
	font-size: .8rem;
}
button.movie-detail-poster { cursor: pointer; }
.movie-detail-poster img { width: 100%; height: 100%; object-fit: cover; }
.movie-detail-poster:focus-visible { outline: 2px solid var(--filmotheque-primary); outline-offset: 3px; }
.movie-detail-trailer {
	position: absolute;
	inset: 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 5px;
	padding-bottom: 8%;
	background: #10191e32;
	color: white;
	opacity: 0;
	transition: opacity .16s ease;
}
.movie-detail-poster:hover .movie-detail-trailer,
.movie-detail-poster:focus-visible .movie-detail-trailer,
.movie-detail-poster-unavailable .movie-detail-trailer { opacity: 1; }
.movie-detail-trailer-play {
	display: grid;
	place-items: center;
	width: 36px;
	height: 36px;
	border: 1px solid #fff9;
	border-radius: 50%;
	background: #10232c;
}
.movie-detail-trailer-label {
	padding: 4px 5px;
	border-radius: 4px;
	background: #10232c;
	font-size: .6875rem;
	font-weight: 600;
	line-height: 1.15;
}
.movie-detail-trailer-caption { display: none; }
.movie-detail-poster-unavailable .movie-detail-trailer {
	inset: auto 0 0;
	padding: 1px;
	background: #10232ce8;
}
.movie-detail-poster-unavailable .movie-detail-trailer-play,
.movie-detail-poster-unavailable .movie-detail-trailer-label { display: none; }
.movie-detail-poster-unavailable .movie-detail-trailer-caption {
	display: block;
	font-size: .625rem;
	font-weight: 600;
	line-height: 1.15;
	white-space: nowrap;
}
@media (hover: none) {
	.movie-detail-trailer { inset: auto 0 0; padding: 1px; background: #10232ce8; opacity: 1; }
	.movie-detail-trailer-play,
	.movie-detail-trailer-label { display: none; }
	.movie-detail-trailer-caption {
		display: block;
		font-size: .625rem;
		font-weight: 600;
		line-height: 1.15;
		white-space: nowrap;
	}
}
@media (prefers-reduced-motion: reduce) {
	.movie-detail-trailer { transition: none; }
}
.v-card .movie-detail-trailer-player-content { padding: 0; background: black; }
.movie-detail-trailer-player {
	display: block;
	width: 100%;
	aspect-ratio: 16 / 9;
	min-height: 200px;
	max-height: 65dvh;
	border: 0;
}
.movie-detail-trailer-player-actions { display: flex; flex-wrap: wrap; justify-content: space-between; }
.movie-detail-notice { padding: 10px 12px; border: 1px solid var(--movie-detail-border); border-radius: 6px; background: var(--movie-detail-wash); }
.movie-detail-source, .movie-detail-file { margin-top: 14px; color: #62554d; font-size: .8rem; overflow-wrap: anywhere; }
@media (max-width: 600px) {
	.movie-detail { margin: 0; border: 0; border-radius: 0; box-shadow: none; }
	.movie-detail-header { position: sticky; top: 0; z-index: 1; background: rgb(var(--v-theme-surface)); }
}
</style>
