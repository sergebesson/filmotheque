<script>
import { movieListStore } from "../../../stores/movie-list.store.js";

export default {
	props: { movie: { type: Object, default: null } },
	emits: ["close"],
	data: () => ({ movieListStore, playbackFailed: false, viewingReported: false }),
	beforeUnmount() { this.releaseVideo(); },
	methods: {
		checkViewing(video) {
			if (!this.movie || this.viewingReported || this.playbackFailed || video.error || !video.played.length) { return; }
			const quality = video.getVideoPlaybackQuality();
			if (video.played.end(0) > video.played.start(0) && quality.totalVideoFrames > quality.droppedVideoFrames) {
				this.viewingReported = true;
				void this.reportViewing();
			}
		},
		async reportViewing() {
			const url = this.movieListStore.viewingUrl(this.movie._id);
			try {
				await fetch(url, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: "{}",
					keepalive: true,
				});
			} catch {
				// Un échec du signal ne doit pas interrompre la lecture.
			}
		},
		releaseVideo() {
			const video = this.$refs.video;
			if (!video) { return; }
			this.checkViewing(video);
			video.pause();
			video.removeAttribute("src");
			video.load();
		},
		close() {
			this.releaseVideo();
			this.playbackFailed = false;
			this.viewingReported = false;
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
					v-if="!playbackFailed" ref="video" class="movie-player-video" :src="movieListStore.streamUrl(movie._id)"
					:aria-label="movie.title" controls autoplay playsinline
					@timeupdate="checkViewing($event.currentTarget)" @error="playbackFailed = true"
				/>
				<div v-else>
					<p role="alert">Impossible de lire ce film dans le navigateur. Le format ou les codecs peuvent être incompatibles.</p>
					<v-btn
						class="mt-3" variant="outlined" color="primary" size="large"
						:href="movieListStore.downloadUrl(movie._id)" :download="movie.file_name"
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
