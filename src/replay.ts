import type { createStadiumAudio } from "./audio";
import type { createField } from "./field";
import { clamp } from "./math";
import { playDuration, playTiming, playSituation } from "./simulation";
import type { Play } from "./types";
import type { ReplayUI } from "./ui";

function clockSeconds(play?: Play) {
	const match = play?.clock?.displayValue?.match(/^(\d+):([0-5]\d)$/);
	return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function playClock(play: Play, next: Play | undefined, progress: number) {
	const start = clockSeconds(play);
	if (start === null || playSituation(play).event) {
		return start;
	}
	const end = next && next.period?.number === play.period?.number ? clockSeconds(next) : null;
	const gap = end === null || end > start ? null : start - end;
	const timing = playTiming(play);
	const active = timing.ground - timing.snap;
	const estimate = Math.round(active * playDuration(play));
	// Short gaps usually end at a whistle. Longer ones include time in the huddle.
	const seconds = gap !== null && gap <= estimate + 3 ? gap : estimate;
	const fraction = clamp((progress - timing.snap) / active, 0, 1);
	return Math.max(0, start - Math.round(seconds * fraction));
}

export function startReplay(
	plays: Play[],
	field: Awaited<ReturnType<typeof createField>>,
	ui: Omit<ReplayUI, "canvas" | "setTeam" | "fail">,
	audio: ReturnType<typeof createStadiumAudio>,
	live = false,
) {
	let index = live ? Math.max(0, plays.length - 3) : 0;
	let waiting = false;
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

	let runoff = 0;
	let lastSecond: number | null = null;
	function updateClock(progress: number) {
		if (!playing && runoff > 0 && progress === 0) {
			return;
		}
		const seconds = playClock(plays[index], plays[index + 1], replaying ? 1 : progress);
		if (seconds === null) {
			return;
		}
		const left = seconds + Math.round(runoff * (1 - field.walkProgress()));
		if (left === lastSecond) {
			return;
		}
		lastSecond = left;
		ui.showClock(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`);
	}

	function showPlay(requestedIndex: number, scroll = true, automatic = false) {
		if (waiting) {
			waiting = false;
			ui.setPlaying(playing);
		}
		const nextIndex = clamp(requestedIndex, 0, plays.length - 1);
		if (nextIndex !== index) {
			// Reset paths are sampled by elapsed time. Resume from the final pose
			// of the original play, even if the viewer skips part of its replay.
			field.beginTransition(replaying ? plays[index] : undefined, resetSeconds);
		}
		const next = plays[nextIndex];
		runoff = 0;
		if (automatic && next.period?.number === plays[index].period?.number) {
			const start = clockSeconds(next);
			const end = playClock(plays[index], next, 1);
			if (start !== null && end !== null) {
				runoff = Math.max(0, end - start);
			}
		}
		setReplay(false);
		index = nextIndex;
		elapsed = 0;
		lastSecond = null;
		ui.showPlay(plays[index], index, plays.length, scroll);
		field.update(plays[index], 0);
	}

	function setPlaying(value: boolean) {
		playing = value;
		ui.setPlaying(playing, waiting);
		lastTime = performance.now();
	}

	function advance() {
		if (index < plays.length - 1) {
			showPlay(index + 1, true, true);
			return;
		}
		setReplay(false);
		elapsed = playDuration(plays[index]);
		waiting = live;
		setPlaying(playing && live);
	}

	function frame(now: number) {
		const deltaSeconds = Math.min((now - lastTime) / 1000, 0.1);
		lastTime = now;
		if (playing && waiting && (index < plays.length - 1 || !live)) {
			if (index < plays.length - 1) {
				showPlay(index + 1, true, true);
			} else {
				waiting = false;
				setPlaying(false);
			}
		}
		if (playing && !waiting && !field.isTransitioning()) {
			if (replaying) {
				resetSeconds += deltaSeconds;
			}
			elapsed += deltaSeconds * (replaying ? 0.5 : 1);
			if (elapsed >= playDuration(plays[index])) {
				const play = plays[index];
				if (slowEnabled && !replaying && !playSituation(play).event) {
					setReplay(true);
					elapsed = playDuration(play) - replaySeconds;
				} else {
					advance();
				}
			}
		}

		const progress = clamp(elapsed / playDuration(plays[index]), 0, 1);
		const remaining = playDuration(plays[index]) - elapsed;
		field.update(
			plays[index],
			progress,
			replaying ? clamp(1 - remaining / replaySeconds, 0, 1) : null,
			plays[index - 1],
		);
		updateClock(progress);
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
	ui.bindControls(
		{
			previous: () => showPlay(index - 1),
			next: () => showPlay(index + 1),
			toggle: () => {
				if (
					!live &&
					!playing &&
					index === plays.length - 1 &&
					elapsed >= playDuration(plays[index])
				) {
					showPlay(0);
				}
				setPlaying(!playing);
			},
			select: showPlay,
			slow: (enabled) => {
				slowEnabled = enabled;
				if (!enabled && replaying) {
					advance();
				}
			},
			skipWalk() {
				if (!field.isTransitioning()) {
					return;
				}
				field.skipTransition();
				runoff = 0;
				field.update(plays[index], 0);
				updateClock(0);
				ui.showWalkSkip(false);
				lastTime = performance.now();
			},
			reset: field.reset,
			wide: field.setWide,
		},
		live,
	);
	setPlaying(live);
	showPlay(index, live);
	ui.ready();
	requestAnimationFrame(frame);

	return (nextPlays: Play[], following = live) => {
		live = following;
		if (!nextPlays.length) {
			return;
		}
		const current = String(plays[index].sequenceNumber);
		const selected = nextPlays.findIndex((p) => String(p.sequenceNumber) === current);
		plays = nextPlays;
		ui.setPlays(plays, showPlay);
		if (selected < 0) {
			showPlay(Math.min(index, plays.length - 1));
		} else {
			index = selected;
			ui.showPlay(plays[index], index, plays.length, false);
			lastSecond = null;
			updateClock(elapsed / playDuration(plays[index]));
		}
	};
}
