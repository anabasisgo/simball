import "@fontsource-variable/akt";
import "./style.css";
import { createStadiumAudio } from "./audio";
import { createField } from "./field";
import { startReplay } from "./replay";
import type { GameState, Play, LiveUpdate } from "./types";
import { createReplayUI } from "./ui";

async function init() {
	const ui = createReplayUI();

	try {
		const id = location.pathname.split("/").at(-1);
		const response = await fetch(`/api/game/${encodeURIComponent(id ?? "")}`);
		if (!response.ok) {
			throw new Error("Could not load game data.");
		}

		const game = await response.json();
		const status = game.status;
		if (status === "pre") {
			throw new Error("This game has not started yet.");
		}
		if (status !== "in" && status !== "post") {
			throw new Error("Game status is unavailable.");
		}

		let replay: Promise<ReturnType<typeof startReplay>> | undefined;

		async function display(game: Pick<GameState, "boxscore">, plays: Play[], live = false) {
			const teams = game.boxscore?.teams;
			const away = teams?.find((x) => x.homeAway === "away")?.team;
			const home = teams?.find((x) => x.homeAway === "home")?.team;
			if (!away || !home || !plays.length) {
				if (status === "post") {
					throw new Error("Replay data is unavailable for this game.");
				}
				return;
			}
			if (replay) {
				(await replay)(plays, live);
				return;
			}
			for (const team of [away, home]) {
				const hex = team.color?.replace(/^#/, "");
				team.color =
					hex && /^[a-f0-9]{6}$/i.test(hex) ? hex : team === away ? "a63c20" : "174f79";
			}
			ui.setTeam("away", away);
			ui.setTeam("home", home);
			replay = createField(ui.canvas, away, home).then((field) =>
				startReplay(plays, field, ui, createStadiumAudio(home), live),
			);
			await replay;
		}

		if (status === "post") {
			await display(game, game.plays ?? []);
			return;
		}
		function connect() {
			const plays = new Map<string, Play>();
			let final = false;
			const url = new URL(`/ws/game/${id}`, location.href);
			url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
			const socket = new WebSocket(url);
			socket.onmessage = (event) => {
				try {
					const update: LiveUpdate = JSON.parse(event.data);
					for (const key of update.removed ?? []) {
						plays.delete(key);
					}
					for (const play of update.plays) {
						plays.set(String(play.sequenceNumber), play);
					}
					final = update.final;
					void display(
						game,
						[...plays.values()].sort(
							(a, b) => Number(a.sequenceNumber) - Number(b.sequenceNumber),
						),
						!final,
					).catch(fail);
					if (final) {
						socket.close();
					}
				} catch (error) {
					console.warn("Invalid game update", error);
				}
			};
			socket.onclose = () => {
				if (!final) {
					setTimeout(connect, 2000);
				}
			};
		}
		connect();
	} catch (error) {
		fail(error);
	}
	function fail(error: unknown) {
		console.error(error);
		ui.fail(error instanceof Error ? error.message : "An unexpected error occurred.");
	}
}
void init();
