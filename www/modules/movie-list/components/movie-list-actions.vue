<script>
const sites = [
	{ id: "themoviedb", label: "TMDB" },
	{ id: "allocine", label: "AlloCiné" },
	{ id: "imdb", label: "IMDb" },
];

export default {
	props: { movie: { type: Object, required: true }, mediaOnly: Boolean },
	emits: ["activate", "watch-movie"],
	data: () => ({ sites }),
	methods: {
		open(site, target) {
			let url = "";
			switch (site) {
				case "themoviedb": url = `https://www.themoviedb.org/movie/${this.movie.themoviedb_id}?language=fr`; break;
				case "allocine": url = `http://www.allocine.fr/film/fichefilm_gen_cfilm=${this.movie.allocine_id}.html`; break;
				case "imdb": url = `https://www.imdb.com/title/${this.movie.imdb_id}`; break;
				default: return;
			}
			window.open(url, target || site);
			this.$emit("activate");
		},
	},
};
</script>

<template>
	<div class="movie-list-actions" role="group" :aria-label="`Actions pour ${movie.title}`">
		<v-btn icon size="44" aria-label="Télécharger" :href="`/api/movies/${movie._id}/download`" :download="movie.file_name" @click="$emit('activate')">
			<v-icon icon="file_download" />
			<v-tooltip activator="parent" :open-delay="500">Télécharger</v-tooltip>
		</v-btn>
		<v-btn icon size="44" aria-label="Regarder en streaming" aria-haspopup="dialog" @click="$emit('watch-movie', $event.currentTarget)">
			<v-icon icon="play_arrow" />
			<v-tooltip activator="parent" :open-delay="500">Regarder en streaming</v-tooltip>
		</v-btn>
		<template v-if="!mediaOnly">
			<span class="movie-list-actions-separator" role="separator" aria-orientation="vertical" />
			<v-btn
				v-for="site in sites" :key="site.id" icon size="44" :class="site.id" :aria-label="site.label"
				@click="open(site.id)" @auxclick.prevent="open(site.id, '_blank')"
			>
				<v-tooltip activator="parent" :open-delay="500">{{ site.label }}</v-tooltip>
			</v-btn>
		</template>
	</div>
</template>

<style>
.movie-list-actions { display: flex; align-items: center; gap: 2px; color: var(--filmotheque-primary); }
.movie-list-actions .v-btn { background-size: 24px; background-position: center; background-repeat: no-repeat; }
.movie-list-actions-separator { flex: 0 0 1px; height: 22px; margin-inline: 4px; background: var(--filmotheque-text-light); }
.movie-list-actions .themoviedb { background-image: url("../images/themoviedb.ico"); }
.movie-list-actions .allocine { background-image: url("../images/allocine.ico"); }
.movie-list-actions .imdb { background-image: url("../images/imdb.ico"); }
</style>
