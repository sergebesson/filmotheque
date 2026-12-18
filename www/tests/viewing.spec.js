import { test, expect } from "@playwright/test";
import { createServer } from "vite";

let playerMethods;

test.beforeAll(async () => {
	const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null } });
	try {
		const { default: player } = await vite.ssrLoadModule("/modules/movie-list/components/movie-player.vue");
		playerMethods = player.methods;
	} finally {
		await vite.close();
	}
});

function videoWithRanges(ranges, duration = 100) {
	return {
		duration,
		played: {
			length: ranges.length,
			start: index => ranges[index][0],
			end: index => ranges[index][1],
		},
		getVideoPlaybackQuality: () => ({ totalVideoFrames: 10, droppedVideoFrames: 1 }),
	};
}

test("visionnage : seuls les intervalles lus comptent pour atteindre 20 %", { tag: "@desktopOnly" }, () => {
	expect(playerMethods.hasReachedViewingThreshold(videoWithRanges([]))).toBe(false);
	expect(playerMethods.hasReachedViewingThreshold(videoWithRanges([[0, 10], [80, 89.99]]))).toBe(false);
	expect(playerMethods.hasReachedViewingThreshold(videoWithRanges([[0, 10], [80, 90]]))).toBe(true);
	expect(playerMethods.hasReachedViewingThreshold(videoWithRanges([[50, 91]], 200))).toBe(true);
});

test("visionnage : durée exploitable et au moins une image affichée", { tag: "@desktopOnly" }, () => {
	for (const duration of [NaN, Infinity, 0, -1]) {
		expect(playerMethods.hasReachedViewingThreshold(videoWithRanges([[0, 30]], duration))).toBe(false);
	}
	const video = videoWithRanges([[0, 30]]);
	for (const frames of [0, 10]) {
		video.getVideoPlaybackQuality = () => ({ totalVideoFrames: frames, droppedVideoFrames: frames });
		expect(playerMethods.hasReachedViewingThreshold(video)).toBe(false);
	}
});

test("visionnage : un seul signal au passage du seuil", { tag: "@desktopOnly" }, () => {
	let reports = 0;
	const player = {
		...playerMethods,
		movie: { _id: "72566" },
		viewingReported: false,
		playbackFailed: false,
		reportViewing() { reports++; },
	};
	player.checkViewing(videoWithRanges([[0, 19]]));
	expect(reports).toBe(0);
	player.checkViewing(videoWithRanges([[0, 20]]));
	expect(reports).toBe(1);
	player.checkViewing(videoWithRanges([[0, 21]]));
	expect(reports).toBe(1);
});
