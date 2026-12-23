import type { createStadiumAudio } from "./audio";
import type { createField } from "./field";
import { clamp } from "./math";
import { playDuration, playSituation } from "./simulation";
import type { Play } from "./types";
import type { ReplayUI } from "./ui";

export function startReplay(
	plays: Play[],
	field: Awaited<ReturnType<typeof createField>>,
	ui: Omit<ReplayUI, "canvas" | "setTeam" | "fail">,
	audio: ReturnType<typeof createStadiumAudio>,
) {
	let index = 0;
	let playing = false;
	let elapsed = 0;
	const replaySeconds = 2.6;
	let slowEnabled = false;
	let replaying = false;
	let resetSeconds = 0;
	function setReplay(active: boolean) {
		replaying = active;
		if (active) {
			resetSeconds = 0;
		}
		ui.showReplay(active);
	}
	let lastTime = performance.now();

	function showPlay(requestedIndex: number, scroll = true) {
		const nextIndex = clamp(requestedIndex, 0, plays.length - 1);
		if (nextIndex !== index) {
			// Reset paths are sampled by elapsed time. Resume from the final pose
			// of the original play, even if the viewer skips part of its replay.
			field.beginTransition(replaying ? plays[index] : undefined, resetSeconds);
		}
		setReplay(false);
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
			if (replaying) {
				resetSeconds += deltaSeconds;
			}
			elapsed += deltaSeconds * (replaying ? 0.5 : 1);
			if (elapsed >= playDuration(plays[index])) {
				const play = plays[index];
				if (slowEnabled && !replaying && !playSituation(play).event) {
					setReplay(true);
					elapsed = playDuration(play) - replaySeconds;
				} else if (index < plays.length - 1) {
					showPlay(index + 1);
				} else {
					setReplay(false);
					elapsed = playDuration(plays[index]);
					setPlaying(false);
				}
			}
		}
		const progress = clamp(elapsed / playDuration(plays[index]), 0, 1);
		const remaining = playDuration(plays[index]) - elapsed;
		field.update(
			plays[index],
			progress,
			replaying ? clamp(1 - remaining / replaySeconds, 0, 1) : null,
		);
		ui.showWalkSkip(field.isTransitioning());
		audio.update(
			plays[index],
			progress,
			playing,
			field.isTransitioning() || replaying,
			plays[index - 1],
		);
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
		slow: (enabled) => {
			slowEnabled = enabled;
			if (!enabled && replaying) {
				if (index < plays.length - 1) {
					showPlay(index + 1);
				} else {
					setReplay(false);
					elapsed = playDuration(plays[index]);
					setPlaying(false);
				}
			}
		},
		skipWalk() {
			if (!field.isTransitioning()) {
				return;
			}
			field.skipTransition();
			field.update(plays[index], 0);
			ui.showWalkSkip(false);
			lastTime = performance.now();
		},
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
