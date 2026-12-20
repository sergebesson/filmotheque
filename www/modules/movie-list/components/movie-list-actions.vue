<script>
const sites = [
	{
		id: "themoviedb", idKey: "themoviedb_id",
		label: "TMDB",
		url: id => `https://www.themoviedb.org/movie/${id}?language=fr`,
	},
	{
		id: "allocine", idKey: "allocine_id",
		label: "AlloCiné",
		url: id => `https://www.allocine.fr/film/fichefilm_gen_cfilm=${id}.html`,
	},
	{
		id: "imdb", idKey: "imdb_id",
		label: "IMDb",
		url: id => `https://www.imdb.com/title/${id}`,
	},
];

export default {
	inject: ["movieActions"],
	props: { movie: { type: Object, required: true }, mediaOnly: Boolean },
	data: () => ({ sites }),
	methods: {
		open(site, target = site.id) {
			const id = this.movie[site.idKey];
			if (id) { window.open(site.url(id), target); }
		},
	},
};
</script>

<template>
	<div class="movie-list-actions" role="group" :aria-label="`Actions pour ${movie.title}`">
		<v-btn
			icon aria-label="Télécharger" aria-keyshortcuts="Control+Enter" @click="movieActions.download(movie)"
		>
			<v-icon icon="file_download" />
			<v-tooltip activator="parent" :open-delay="500" open-on-focus>Télécharger · Ctrl + Entrée</v-tooltip>
		</v-btn>
		<v-btn
			icon aria-label="Regarder en streaming" aria-keyshortcuts="Alt+Enter" aria-haspopup="dialog" @click="movieActions.watch(movie)"
		>
			<v-icon icon="play_arrow" />
			<v-tooltip activator="parent" :open-delay="500" open-on-focus>Regarder en streaming · Alt + Entrée</v-tooltip>
		</v-btn>
		<template v-if="!mediaOnly">
			<span class="movie-list-actions-separator" role="separator" aria-orientation="vertical" />
			<v-btn
				v-for="site in sites" :key="site.id" icon :class="site.id" :aria-label="site.label"
				:disabled="!movie[site.idKey]" @click="open(site)" @auxclick.prevent="open(site, '_blank')"
			>
				<v-tooltip activator="parent" :open-delay="500">{{ site.label }}</v-tooltip>
			</v-btn>
		</template>
	</div>
</template>

<style>
.movie-list-actions { display: flex; align-items: center; gap: 2px; color: var(--filmotheque-primary); }
.movie-list-actions .v-btn {
	width: 44px;
	height: 44px;
	background-size: 24px;
	background-position: center;
	background-repeat: no-repeat;
}
.movie-list-actions-separator { flex: 0 0 1px; height: 22px; margin-inline: 4px; background: var(--filmotheque-text-light); }
.movie-list-actions .themoviedb { background-image: url("../images/themoviedb.ico"); }
.movie-list-actions .allocine { background-image: url("../images/allocine.ico"); }
.movie-list-actions .imdb { background-image: url("../images/imdb.ico"); }
</style>
