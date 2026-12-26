import type { createStadiumAudio } from "./audio";
import { playKey } from "./feed";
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
	let active = plays[index];
	let waiting = false;
	let playing = false;
	let elapsed = 0;
	const replaySeconds = 2.6;
	let slowEnabled = true;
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
		const seconds = playClock(active, plays[index + 1], replaying ? 1 : progress);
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
			field.beginTransition(replaying ? active : undefined, resetSeconds);
		}
		const next = plays[nextIndex];
		runoff = 0;
		if (automatic && next.period?.number === active.period?.number) {
			const start = clockSeconds(next);
			const end = playClock(active, next, 1);
			if (start !== null && end !== null) {
				runoff = Math.max(0, end - start);
			}
		}
		setReplay(false);
		index = nextIndex;
		active = next;
		elapsed = 0;
		lastSecond = null;
		ui.showPlay(active, index, plays.length, scroll);
		field.update(active, 0);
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
		elapsed = playDuration(active);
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
			if (elapsed >= playDuration(active)) {
				const play = active;
				if (slowEnabled && !replaying && !playSituation(play).event) {
					active = plays[index];
					setReplay(true);
					elapsed = playDuration(active) - replaySeconds;
				} else {
					advance();
				}
			}
		}

		const progress = clamp(elapsed / playDuration(active), 0, 1);
		const remaining = playDuration(active) - elapsed;
		field.update(
			active,
			progress,
			replaying ? clamp(1 - remaining / replaySeconds, 0, 1) : null,
			plays[index - 1],
		);
		updateClock(progress);
		ui.showWalkSkip(field.isTransitioning());
		audio.update(active, progress, playing, field.isTransitioning(), plays[index - 1]);
		requestAnimationFrame(frame);
	}

	ui.setPlays(plays, showPlay);
	ui.bindControls({
		previous: () => showPlay(index - 1),
		next: () => showPlay(index + 1),
		toggle: () => {
			if (
				!live &&
				!playing &&
				index === plays.length - 1 &&
				elapsed >= playDuration(active)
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
			field.update(active, 0);
			updateClock(0);
			ui.showWalkSkip(false);
			lastTime = performance.now();
		},
		reset: field.reset,
		wide: field.setWide,
	});
	setPlaying(live);
	showPlay(index, live);
	ui.ready();
	requestAnimationFrame(frame);

	return (nextPlays: Play[], following = live) => {
		live = following;
		if (!nextPlays.length) {
			return;
		}
		const current = playKey(active);
		const selected = nextPlays.findIndex((p) => playKey(p) === current);
		plays = nextPlays;
		ui.setPlays(plays, showPlay);
		if (selected < 0) {
			showPlay(Math.min(index, plays.length - 1));
		} else {
			index = selected;
			const corrected = plays[index];
			active =
				elapsed === 0
					? corrected
					: { ...active, homeScore: corrected.homeScore, awayScore: corrected.awayScore };
			ui.showPlay(corrected, index, plays.length, false);
			lastSecond = null;
			updateClock(elapsed / playDuration(active));
		}
	};
}
