import "@fontsource-variable/akt";
import "./style.css";
import "./games.css";
import { createIcon } from "./icons";

interface Game {
	id: string;
	date: string;
	status: { type: { state: string; shortDetail: string } };
	competitions: {
		competitors: {
			homeAway: string;
			score: string;
			team: { displayName: string; color?: string };
		}[];
	}[];
}
export interface Board {
	season: { year: number; type: number };
	week?: { number: number };
	leagues: {
		calendar: {
			label: string;
			value: string;
			entries?: { label: string; value: string; startDate: string }[];
		}[];
	}[];
	events: Game[];
}

const games = document.querySelector<HTMLElement>("#games")!;
const week = document.querySelector<HTMLSelectElement>("#week")!;
const message = document.querySelector<HTMLElement>("#message")!;
const day = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric" });
const time = new Intl.DateTimeFormat("en-US", {
	hour: "numeric",
	minute: "2-digit",
	timeZoneName: "short",
});

async function scoreboard(key: string): Promise<Board> {
	const response = await fetch(key ? `/api/games?week=${key}` : "/api/games");
	if (!response.ok) {
		throw new Error("Could not load games.");
	}
	return response.json();
}

function matchup(game: Game) {
	const { state, shortDetail } = game.status.type;
	const scheduled = state === "pre";
	const row = document.createElement(scheduled ? "div" : "a");
	row.className = "matchup";
	if (row instanceof HTMLAnchorElement) {
		row.href = `/game/${encodeURIComponent(game.id)}`;
	}
	const teams = document.createElement("div");
	const competitors = game.competitions[0].competitors;
	for (const side of ["away", "home"]) {
		const entry = competitors.find((c) => c.homeAway === side);
		if (!entry) {
			continue;
		}
		const line = document.createElement("div");
		line.className = "club";
		if (entry.team.color) {
			line.style.borderColor = "#" + entry.team.color;
		}
		line.textContent = entry.team.displayName;
		if (!scheduled) {
			const score = document.createElement("strong");
			score.textContent = entry.score;
			line.append(score);
			if (
				state === "post" &&
				competitors.some((c) => Number(c.score) > Number(entry.score))
			) {
				line.classList.add("loser");
			}
		}
		teams.append(line);
	}
	const detail = document.createElement("span");
	detail.className = "game-detail";
	detail.textContent =
		scheduled && shortDetail.includes(":") ? time.format(new Date(game.date)) : shortDetail;
	if (!scheduled) {
		const action = document.createElement("strong");
		action.append(createIcon("play"), state === "in" ? "Live" : "Replay");
		detail.append(action);
	}
	row.append(teams, detail);
	return row;
}

function section(title: string, events: Game[]) {
	if (!events.length) {
		return;
	}
	const group = document.createElement("section");
	const heading = document.createElement("h2");
	heading.textContent = title;
	group.append(heading);
	let previous = "";
	for (const game of events) {
		const date = day.format(new Date(game.date));
		if (date !== previous) {
			const label = document.createElement("h3");
			label.textContent = date;
			group.append(label);
			previous = date;
		}
		group.append(matchup(game));
	}
	games.append(group);
}

function render(events: Game[]) {
	games.replaceChildren();
	const sorted = events.toSorted((a, b) => Date.parse(a.date) - Date.parse(b.date));
	section(
		"Live now",
		sorted.filter((g) => g.status.type.state === "in"),
	);
	section("Replays", sorted.filter((g) => g.status.type.state === "post").reverse());
	section(
		"Upcoming",
		sorted.filter((g) => g.status.type.state === "pre"),
	);
	message.textContent = games.childElementCount ? "" : "No games this week.";
}

async function load() {
	week.disabled = true;
	message.textContent = "Loading games…";
	games.replaceChildren();
	try {
		const board = await scoreboard(week.value);
		render(board.events);
		if (week.value) {
			return;
		}
		const year = board.season.year;
		const current = `${year}-${board.season.type}-${board.week?.number}`;
		week.length = 1;
		let previous = "";
		for (const phase of board.leagues[0].calendar) {
			for (const entry of phase.entries ?? []) {
				const key = `${year}-${phase.value}-${entry.value}`;
				if (key !== current && Date.parse(entry.startDate) > Date.now()) {
					continue;
				}
				week.add(new Option(`${year} ${phase.label} · ${entry.label}`, key), 1);
				if (key !== current) {
					previous = key;
				}
			}
		}
		if (previous) {
			try {
				const past = await scoreboard(previous);
				const ids = new Set(board.events.map((g) => g.id));
				render([
					...board.events,
					...past.events.filter((g) => g.status.type.state === "post" && !ids.has(g.id)),
				]);
			} catch {
				message.textContent = "Could not load the previous week's replays.";
			}
		}
	} catch {
		message.textContent = "Could not load games. Refresh to try again.";
	} finally {
		week.disabled = false;
	}
}
week.onchange = load;
void load();
