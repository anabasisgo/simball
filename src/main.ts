import "@fontsource-variable/akt";
import "./style.css";
import { createStadiumAudio } from "./audio";
import { parseCapture } from "./capture";
import { createField } from "./field";
import { startReplay } from "./replay";
import type { Play, Team } from "./types";
import { createReplayUI } from "./ui";

async function init() {
	const ui = createReplayUI();

	try {
		const id = location.pathname.split("/").at(-1);
		const response = await fetch(`/api/game/${encodeURIComponent(id ?? "")}`);
		if (!response.ok) throw new Error("Could not load game data.");

		const game = await response.json();
		const competition = game.header?.competitions?.[0];
		const status = competition?.status?.type?.state;
		if (status === "pre") throw new Error("This game has not started yet.");
		if (status !== "in" && status !== "post") throw new Error("Game status is unavailable.");

		let initialized = false;
		let updatePlays: ((plays: Play[]) => void) | undefined;

		const display = async (away: Team, home: Team, plays: Play[]) => {
			if (!plays.length) return;
			if (initialized) {
				updatePlays?.(plays);
				return;
			}
			initialized = true;
			ui.setTeam("away", away);
			ui.setTeam("home", home);
			const field = await createField(ui.canvas, away, home);
			updatePlays = startReplay(plays, field, ui, createStadiumAudio(home));
		};

		if (status === "post") {
			const teams = game.boxscore?.teams ?? [];
			const away = teams.find((x: { homeAway: string }) => x.homeAway === "away")?.team;
			const home = teams.find((x: { homeAway: string }) => x.homeAway === "home")?.team;
			const plays = (game.plays ??
				game.drives?.previous?.flatMap((d: { plays?: Play[] }) => d.plays ?? []) ??
				[]) as Play[];
			if (!away || !home || !plays.length)
				throw new Error("Replay data is unavailable for this game.");
			await display(away, home, plays);
		} else {
			let records: string[] = [];
			const connect = () => {
				const socket = new WebSocket(
					`${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/ws/game/${id}`,
				);
				socket.onmessage = (event) => {
					records.push(String(event.data));
					try {
						const { state, plays } = parseCapture(records.join("\n"));
						const teams = state.boxscore?.teams ?? [];
						const away = teams.find((x) => x.homeAway === "away")?.team;
						const home = teams.find((x) => x.homeAway === "home")?.team;
						if (away && home) void display(away, home, plays);
					} catch {
						/* Wait for a complete checkpoint. */
					}
				};
				socket.onclose = () => {
					records = [];
					setTimeout(connect, 2000);
				};
			};
			connect();
		}
	} catch (error) {
		console.error(error);
		ui.fail(error instanceof Error ? error.message : "An unexpected error occurred.");
	}
}

void init();
