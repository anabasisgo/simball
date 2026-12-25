import { subscribe } from "./browserStream";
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
	async getScoreboard(week) {
		if (week && !validWeek.test(week)) {
			throw Error("Invalid week");
		}
		const [year, type, number] = week?.split("-") ?? [];
		const query = week ? `?dates=${year}&seasontype=${type}&week=${number}` : "";
		return normalizeBoard(await request<Board>(base + "/scoreboard" + query), week);
	},
	async getGame(id, signal) {
		if (!validId.test(id)) {
			throw Error("Invalid game");
		}
		return normalizeGame(await request(base + "/summary?event=" + id, signal));
	},
	subscribe,
};
