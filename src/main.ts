import { createStadiumAudio } from "./audio";
import { subscribe } from "./browserStream";
import { validId, type GameDetails } from "./data";
import { getGame } from "./espn";
import "@fontsource-variable/akt";

import "./style.css";
import { playKey } from "./feed";
import { createField } from "./field";
import { loadRoster, preparePlays } from "./lineup";
import { startReplay } from "./replay";
import type { GameState, Play } from "./types";
import { createReplayUI } from "./ui";

async function init() {
	const ui = createReplayUI();

	try {
		const params = new URLSearchParams(location.search);
		const id = params.get("id");
		if (!id || !validId.test(id)) {
			throw Error("Invalid game ID.");
		}
		const controller = new AbortController();
		window.addEventListener("pagehide", () => controller.abort(), { once: true });
		let game: GameDetails | undefined;
		const hinted = params.get("live") === "1";
		window.addEventListener("pageshow", (event) => {
			if (event.persisted) {
				location.reload();
			}
		});
		let roster: Awaited<ReturnType<typeof loadRoster>> = [];
		let latest: Play[] = [];
		let following = false;
		let replay: Promise<ReturnType<typeof startReplay>> | undefined;

		async function display(game: Pick<GameState, "boxscore">, plays: Play[], live = false) {
			const teams = game.boxscore?.teams;
			const away = teams?.find((x) => x.homeAway === "away")?.team;
			const home = teams?.find((x) => x.homeAway === "home")?.team;
			if (!away || !home || !plays.length) {
				if (!live) {
					throw new Error("Replay data is unavailable for this game.");
				}
				return;
			}
			latest = plays;
			following = live;
			const prepare = () => preparePlays(latest, [away, home], roster);
			if (replay) {
				(await replay)(prepare(), following);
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
				startReplay(prepare(), field, ui, createStadiumAudio(home), live),
			);
			void Promise.all([loadRoster(id!, away), loadRoster(id!, home)])
				.then(async (groups) => {
					roster = groups.flat();
					if (roster.length) {
						(await replay!)(prepare(), following);
					}
				})
				.catch(() => {
					/* Optional lineup data is unavailable. */
				});
			await replay;
		}

		const plays = new Map<string, Play>();
		let final = false;
		function render() {
			if (!game || controller.signal.aborted) {
				return;
			}
			void display(
				game,
				[...plays.values()].sort(
					(a, b) => Number(a.sequenceNumber) - Number(b.sequenceNumber),
				),
				!final,
			).catch(fail);
			if (final) {
				controller.abort();
			}
		}
		let loading = false;
		async function summary() {
			if (loading || controller.signal.aborted) {
				return;
			}
			loading = true;
			try {
				const details = await getGame(id!, controller.signal);
				if (controller.signal.aborted) {
					return;
				}
				if (details.status === "pre") {
					throw Error("This game has not started yet.");
				}
				if (details.status !== "in" && details.status !== "post") {
					throw Error("Game status is unavailable.");
				}
				game = details;
				for (const p of details.plays ?? []) {
					const key = playKey(p);
					if (!plays.has(key)) {
						plays.set(key, p);
					}
				}
				if (game.status === "post") {
					controller.abort();
					await display(game, game.plays ?? []);
				} else if (plays.size) {
					render();
				}
			} finally {
				loading = false;
			}
		}
		if (!hinted) {
			await summary();
		}
		if (controller.signal.aborted) {
			return;
		}
		const timer = setTimeout(() => {
			if (!game) {
				void summary().catch(fail);
			}
		}, 15000);
		const stalled = setTimeout(() => {
			if (!replay && !controller.signal.aborted) {
				ui.fail(
					"Still waiting for live plays. Reconnecting automatically. Refresh to retry.",
				);
			}
		}, 45000);
		controller.signal.addEventListener(
			"abort",
			() => {
				clearTimeout(timer);
				clearTimeout(stalled);
			},
			{ once: true },
		);
		await subscribe(id, controller.signal, (update, details) => {
			if (update.snapshot) {
				plays.clear();
			}
			for (const key of update.removed ?? []) {
				plays.delete(key);
			}
			for (const play of update.plays) {
				plays.set(playKey(play), play);
			}

			final = update.final;
			if (!game && details) {
				clearTimeout(timer);
				if (
					details.status === "in" &&
					["away", "home"].every((side) =>
						details.boxscore?.teams?.some(
							(t) => t.homeAway === side && t.team?.abbreviation,
						),
					)
				) {
					game = details;
				} else {
					void summary().catch(fail);
					return;
				}
			}
			render();
		});
	} catch (error) {
		fail(error);
	}
	function fail(error: unknown) {
		console.error(error);
		ui.fail(
			(error instanceof Error ? error.message : "An unexpected error occurred.") +
				" Refresh to retry.",
		);
	}
}
void init();
