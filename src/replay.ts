import type { createStadiumAudio } from "./audio";
import type { createField } from "./field";
import { clamp } from "./math";
import { playDuration } from "./simulation";
import type { Play } from "./types";
import type { ReplayUI } from "./ui";

export function startReplay(
	plays: Play[],
	field: Awaited<ReturnType<typeof createField>>,
	ui: ReplayUI,
	audio: ReturnType<typeof createStadiumAudio>,
) {
	let index = 0;
	let playing = false;
	let elapsed = 0;
	let lastTime = performance.now();

	function showPlay(requestedIndex: number, scroll = true) {
		const nextIndex = clamp(requestedIndex, 0, plays.length - 1);
		if (nextIndex !== index) {
			field.beginTransition();
		}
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
			if (elapsed >= playDuration(plays[index])) {
				if (index < plays.length - 1) {
					showPlay(index + 1);
				} else {
					elapsed = playDuration(plays[index]);
					setPlaying(false);
				}
			}
		}
		const progress = clamp(elapsed / playDuration(plays[index]), 0, 1);
		field.update(plays[index], progress);
		audio.update(plays[index], progress, playing && !field.isTransitioning());
		requestAnimationFrame(frame);
	}

	ui.setPlays(plays, showPlay);
	ui.bindControls({
		previous: () => showPlay(index - 1),
		next: () => showPlay(index + 1),
		toggle: () => {
			if (!playing && index === plays.length - 1 && elapsed >= playDuration(plays[index])) {
				showPlay(0);
			}
			setPlaying(!playing);
		},
		select: showPlay,
		reset: field.reset,
		wide: field.setWide,
	});
	ui.setPlaying(false);
	showPlay(0, false);
	ui.ready();
	requestAnimationFrame(frame);

	return (nextPlays: Play[]) => {
		plays = nextPlays;
		ui.setPlays(plays, showPlay);
		if (index >= plays.length) {
			showPlay(plays.length - 1);
		} else {
			ui.showPlay(plays[index], index, plays.length, false);
		}
	};
}
