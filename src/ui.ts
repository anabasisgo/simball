import { createIcon } from "./icons";
import { playDuration, playKind } from "./simulation";
import type { Play, Team } from "./types";

function element<K extends keyof HTMLElementTagNameMap>(
	id: string,
	tag: K,
): HTMLElementTagNameMap[K] {
	const result = document.getElementById(id);
	if (!result || result.localName !== tag) {
		throw new Error(`Expected <${tag}> with id "${id}".`);
	}
	return result as HTMLElementTagNameMap[K];
}

function periodLabel(period = 0) {
	if (period <= 4) {
		return `Q${period || "—"}`;
	}
	return period === 5 ? "OT" : `OT ${period - 4}`;
}

export function createReplayUI() {
	const slowReplay = element("slow-replay", "input");
	const skipWalk = element("skip-walk", "button");
	const badge = element("replay-badge", "output");
	const canvas = element("field", "canvas");
	const replay = element("replay", "main");
	const fullscreen = element("fullscreen", "button");
	fullscreen.prepend(createIcon("fullscreen"));
	const reset = element("camera-reset", "button");
	const scrub = element("scrub", "input");
	const previous = element("prev", "button");
	const toggle = element("toggle", "button");
	const next = element("next", "button");
	skipWalk.prepend(createIcon("forward"));
	previous.prepend(createIcon("previous"));
	next.append(createIcon("next"));
	reset.prepend(createIcon("reset"));
	const overlay = element("overlay", "div");
	const statusTitle = element("status-title", "strong");
	const statusText = element("status-text", "p");
	const awayScore = element("away-score", "strong");
	const homeScore = element("home-score", "strong");
	const clock = element("clock", "strong");
	const period = element("period", "small");
	const playNumber = element("play-number", "span");
	const playType = element("play-type", "span");
	const playbackState = element("playback-state", "output");
	const playTitle = element("play-title", "h1");
	const description = element("description", "p");
	const scoreDown = element("score-down", "small");
	const down = element("down", "strong");
	const position = element("position", "strong");
	const counter = element("counter", "output");
	const playCount = element("play-count", "span");
	const timeline = element("timeline", "div");
	let timelineButtons: HTMLButtonElement[] = [];

	const teams = new Map<string, Team>();
	function possession(play: Play) {
		const ref = play.start?.team ?? play.team;
		return teams.get(String(ref?.$key ?? ref?.id));
	}
	function setTeam(side: "away" | "home", team: Team) {
		teams.set(String(team.id), team);
		const panel = element(`${side}-score`, "strong").parentElement!;
		panel.style.setProperty("--team", "#" + team.color);
		element(`${side}-name`, "span").textContent = team.location || team.displayName || side;
		element(`${side}-abbr`, "strong").textContent = team.abbreviation || "—";
	}

	function setPlays(plays: Play[], selectPlay: (index: number) => void) {
		scrub.max = String(plays.length - 1);
		playCount.textContent = `${plays.length} plays`;
		timelineButtons = plays.map((play, index) => {
			const button = document.createElement("button");
			button.type = "button";
			const team = possession(play);
			if (team) {
				button.style.setProperty("--team", "#" + team.color);
			}
			if (/touchdown|field-goal-good/.test(playKind(play))) {
				button.classList.add("scoring");
			}

			const number = document.createElement("span");
			number.className = "timeline-index";
			number.textContent = String(index + 1);
			const time = document.createElement("time");
			time.textContent = `${periodLabel(play.period?.number)} ${play.clock?.displayValue || ""}`;
			const content = document.createElement("div");
			const title = document.createElement("b");
			title.textContent = play.shortText || play.type?.text || "Game event";
			const subtitle = document.createElement("span");
			subtitle.className = "timeline-context";
			subtitle.textContent = [
				team?.abbreviation,
				play.start?.downDistanceText || play.type?.text,
			]
				.filter(Boolean)
				.join("  ");
			const selection = document.createElement("span");
			selection.className = "timeline-selection";
			selection.textContent = "Selected play";
			content.append(title, subtitle, selection);
			button.append(number, time, content);
			button.addEventListener("click", () => selectPlay(index));
			return button;
		});
		timeline.replaceChildren(...timelineButtons);
		for (const control of [scrub, previous, toggle, next]) {
			control.disabled = false;
		}
	}

	function showPlay(play: Play, index: number, total: number, scroll: boolean) {
		element("duration", "span").textContent = `${playDuration(play).toFixed(1)} s replay`;
		for (const score of [awayScore, homeScore]) {
			const team = possession(play);
			const active =
				!!team &&
				team.abbreviation === score.parentElement?.querySelector(".team-abbr")?.textContent;
			score.parentElement!.classList.toggle("possession", active);
			score.parentElement!.setAttribute("aria-label", active ? "Possession" : "");
		}
		awayScore.textContent = String(play.awayScore ?? "—");
		homeScore.textContent = String(play.homeScore ?? "—");
		clock.textContent = play.clock?.displayValue || "—";
		period.textContent = periodLabel(play.period?.number);
		playNumber.textContent = `Play ${index + 1} of ${total}`;
		playType.textContent = play.type?.text || "Game event";
		scrub.setAttribute("aria-valuetext", `Play ${index + 1} of ${total}`);
		playTitle.textContent = play.shortText || play.type?.text || "Game event";
		description.textContent = play.text || "No description for this play.";
		const start = play.start;
		const ordinal = ["", "1st", "2nd", "3rd", "4th"][start?.down ?? 0];
		const situation =
			start?.shortDownDistanceText ||
			(ordinal ? `${ordinal} & ${start?.distance ?? "—"}` : "");
		scoreDown.textContent = situation;
		down.textContent = situation || "—";
		position.textContent = play.start?.possessionText || "—";
		previous.disabled = index === 0;
		next.disabled = index === total - 1;
		scrub.value = String(index);
		counter.textContent = `${index + 1} / ${total}`;
		timelineButtons.forEach((button, buttonIndex) => {
			const active = buttonIndex === index;
			if (active) {
				button.setAttribute("aria-current", "true");
				if (scroll) {
					const top =
						button.getBoundingClientRect().top - timeline.getBoundingClientRect().top;
					const bottom = top + button.offsetHeight;
					if (top < 0) {
						timeline.scrollTop += top;
					} else if (bottom > timeline.clientHeight) {
						timeline.scrollTop += bottom - timeline.clientHeight;
					}
				}
			} else {
				button.removeAttribute("aria-current");
			}
		});
	}

	function setPlaying(playing: boolean, waiting = false) {
		toggle.replaceChildren(createIcon(playing ? "pause" : "play"), playing ? "Pause" : "Play");
		toggle.setAttribute("aria-pressed", String(playing));
		playbackState.textContent = playing
			? waiting
				? "Waiting for next play"
				: "Playing"
			: "Paused";
		toggle.setAttribute("aria-label", playing ? "Pause" : "Play");
		toggle.title = playing ? "Pause" : "Play";
	}

	function bindControls(actions: {
		previous: () => void;
		next: () => void;
		toggle: () => void;
		select: (index: number) => void;
		skipWalk: () => void;
		reset: () => void;
		slow: (enabled: boolean) => void;
		wide: (value: boolean) => void;
	}) {
		fullscreen.disabled = !document.fullscreenEnabled;
		fullscreen.addEventListener("click", async () => {
			try {
				await replay.requestFullscreen();
				if (toggle.getAttribute("aria-pressed") !== "true") {
					actions.toggle();
				}
			} catch {
				fullscreen.textContent = "Fullscreen unavailable";
			}
		});
		document.addEventListener("keydown", (event) => {
			if (
				document.fullscreenElement !== replay ||
				event.code !== "Space" ||
				(event.target instanceof Element && event.target.matches("button,select,input"))
			) {
				return;
			}
			event.preventDefault();
			if (!event.repeat) {
				actions.toggle();
			}
		});
		canvas.addEventListener("dblclick", () => {
			if (document.fullscreenElement === replay) {
				void document.exitFullscreen();
			}
		});
		slowReplay.checked = true;
		slowReplay.addEventListener("change", () => actions.slow(slowReplay.checked));
		previous.addEventListener("click", actions.previous);
		next.addEventListener("click", actions.next);
		toggle.addEventListener("click", actions.toggle);
		skipWalk.addEventListener("click", actions.skipWalk);
		reset.addEventListener("click", actions.reset);
		element("camera-view", "select").addEventListener("change", (event) =>
			actions.wide((event.target as HTMLSelectElement).value === "wide"),
		);
		scrub.addEventListener("input", () => actions.select(Number(scrub.value)));
	}

	function fail(message: string) {
		overlay.hidden = false;
		statusTitle.textContent = "Unable to load the replay";
		statusText.textContent = message;
	}

	return {
		canvas,
		showWalkSkip(visible: boolean) {
			if (skipWalk.hidden === visible) {
				if (!visible && document.activeElement === skipWalk) {
					toggle.focus({ preventScroll: true });
				}
				skipWalk.hidden = !visible;
			}
		},
		showReplay: (active: boolean) => {
			badge.hidden = !active;
		},
		setTeam,
		setPlays,
		showClock(value: string) {
			clock.textContent = value;
		},
		showPlay,
		setPlaying,
		bindControls,
		fail,
		ready: () => {
			overlay.hidden = true;
		},
	};
}

export type ReplayUI = ReturnType<typeof createReplayUI>;
