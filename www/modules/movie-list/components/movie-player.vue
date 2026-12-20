<script>
import { movieService } from "../../../services/movie.service.js";

const viewingThreshold = 0.2;

export default {
	props: { movie: { type: Object, default: null } },
	emits: ["close"],
	data: () => ({ movieService, playbackFailed: false, viewingReported: false }),
	beforeUnmount() { this.releaseVideo(); },
	methods: {
		hasReachedViewingThreshold(video) {
			const { duration, played } = video;
			if (!Number.isFinite(duration) || duration <= 0) { return false; }

			// Le navigateur fusionne les passages relus et exclut les portions sautées.
			let playedDuration = 0;
			for (let i = 0; i < played.length; i++) {
				playedDuration += played.end(i) - played.start(i);
			}
			if (playedDuration < duration * viewingThreshold) { return false; }

			// La lecture peut avancer avec le son seul.
			const quality = video.getVideoPlaybackQuality();
			return quality.totalVideoFrames > quality.droppedVideoFrames;
		},
		checkViewing(video) {
			if (!this.movie || this.viewingReported || this.playbackFailed || video.error) { return; }
			if (!this.hasReachedViewingThreshold(video)) { return; }
			this.viewingReported = true;
			void this.reportViewing();
		},
		async reportViewing() {
			try {
				await movieService.reportViewing(this.movie._id);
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
					v-if="!playbackFailed" ref="video" class="movie-player-video" :src="movieService.streamUrl(movie._id)"
					:aria-label="movie.title" controls autoplay playsinline
					@timeupdate="checkViewing($event.currentTarget)" @error="playbackFailed = true"
				/>
				<div v-else>
					<p role="alert">Impossible de lire ce film dans le navigateur. Le format ou les codecs peuvent être incompatibles.</p>
					<v-btn
						class="mt-3" variant="outlined" color="primary" size="large"
						:href="movieService.downloadUrl(movie._id)" :download="movie.file_name"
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
