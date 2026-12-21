import type { createField } from "./field";
import { clamp } from "./math";
import type { Play } from "./types";
import type { ReplayUI } from "./ui";

const PLAY_DURATION_SECONDS = 5.5;

export function startReplay(plays: Play[], field: ReturnType<typeof createField>, ui: ReplayUI) {
	let index = 0;
	let playing = false;
	let elapsed = 0;
	let lastTime = performance.now();

	function showPlay(requestedIndex: number, scroll = true) {
		const nextIndex = clamp(requestedIndex, 0, plays.length - 1);
		if (nextIndex !== index) field.beginTransition();
		index = nextIndex;
		elapsed = 0;
		ui.showPlay(plays[index], index, plays.length, scroll);
		field.update(plays[index], 0);
	}

	function setPlaying(value: boolean) {
		playing = value;
		ui.setPlaying(playing);
		lastTime = performance.now();
	}

	function frame(now: number) {
		const deltaSeconds = Math.min((now - lastTime) / 1000, 0.1);
		lastTime = now;
		if (playing && !field.isTransitioning()) {
			elapsed += deltaSeconds;
			if (elapsed >= PLAY_DURATION_SECONDS) {
				if (index < plays.length - 1) showPlay(index + 1);
				else {
					elapsed = PLAY_DURATION_SECONDS;
					setPlaying(false);
				}
			}
		}
		field.update(plays[index], clamp(elapsed / PLAY_DURATION_SECONDS, 0, 1));
		requestAnimationFrame(frame);
	}

	ui.setPlays(plays, showPlay);
	ui.bindControls({
		previous: () => showPlay(index - 1),
		next: () => showPlay(index + 1),
		toggle: () => {
			if (!playing && index === plays.length - 1 && elapsed >= PLAY_DURATION_SECONDS)
				showPlay(0);
			setPlaying(!playing);
		},
		select: showPlay,
		reset: field.reset,
	});
	ui.setPlaying(false);
	showPlay(0, false);
	ui.ready();
	requestAnimationFrame(frame);
}
