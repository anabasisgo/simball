import { subscribe } from "./browserStream";
import { cachedBoard, cachedGame, deduplicate } from "./cache";
import {
	request,
	validWeek,
	validId,
	normalizeBoard,
	normalizeGame,
	type GameProvider,
	type Board,
} from "./data";
const base = "https://site.web.api.espn.com/apis/site/v2/sports/football/nfl";
export const provider: GameProvider = {
	getScoreboard: deduplicate(async (week) => {
		if (week && !validWeek.test(week)) {
			throw Error("Invalid week");
		}
		const [year, type, number] = week?.split("-") ?? [];
		const query = week ? `?dates=${year}&seasontype=${type}&week=${number}` : "";
		return cachedBoard(week, async () =>
			normalizeBoard(await request<Board>(base + "/scoreboard" + query), week),
		);
	}),
	getGame: deduplicate(async (id, signal) => {
		if (!validId.test(id)) {
			throw Error("Invalid game");
		}
		return cachedGame(id, async () =>
			normalizeGame(await request(base + "/summary?event=" + id, signal)),
		);
	}),
	subscribe,
};
