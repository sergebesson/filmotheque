<script>
export default {
	props: { movie: { type: Object, default: null } },
	emits: ["close"],
	data: () => ({ playbackFailed: false }),
	beforeUnmount() { this.releaseVideo(); },
	methods: {
		releaseVideo() {
			const video = this.$refs.video;
			if (!video) { return; }
			video.pause();
			video.removeAttribute("src");
			video.load();
		},
		close() {
			this.releaseVideo();
			this.playbackFailed = false;
			this.$emit("close");
		},
	},
};
</script>

<template>
	<v-dialog :model-value="!!movie" :aria-label="movie?.title" max-width="960" scrollable @update:model-value="close">
		<v-card v-if="movie" :title="movie.title">
			<v-card-text>
				<video
					v-if="!playbackFailed" ref="video" class="movie-player-video" :src="`/api/movies/${movie._id}/stream`"
					:aria-label="movie.title" controls autoplay playsinline @error="playbackFailed = true"
				/>
				<div v-else>
					<p role="alert">Impossible de lire ce film dans le navigateur. Le format ou les codecs peuvent être incompatibles.</p>
					<v-btn
						class="mt-3" variant="outlined" color="primary" size="large"
						:href="`/api/movies/${movie._id}/download`" :download="movie.file_name"
					>
						Télécharger le film
					</v-btn>
				</div>
			</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn size="large" @click="close">Fermer</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>
</template>

<style>
.movie-player-video {
	display: block;
	width: 100%;
	aspect-ratio: 16 / 9;
	max-height: 65dvh;
	background: black;
}
</style>
