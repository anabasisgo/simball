import { playKey, replayPlay } from "./feed";
import type { GameState, Play, Team } from "./types";
export interface GameDetails extends Pick<GameState, "boxscore"> {
	status?: string;
	plays?: Play[];
}
export const validWeek = /^\d{4}-[123]-[1-9]\d?$/;
export const validId = /^\d+$/;
export interface Game {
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
	week?: { number?: number };
	leagues: {
		calendar: {
			label: string;
			value: string;
			entries?: { label: string; value: string; startDate: string }[];
		}[];
	}[];
	events: Game[];
}

export function normalizeBoard(board: Board, week?: string) {
	const events = board.events.map(
		({
			id,
			date,
			status: {
				type: { state, shortDetail },
			},
			competitions,
		}) => ({
			id,
			date,
			status: { type: { state, shortDetail } },
			competitions: [
				{
					competitors: competitions[0].competitors.map(
						({ homeAway, score, team: { displayName, color } }) => ({
							homeAway,
							score,
							team: { displayName, color },
						}),
					),
				},
			],
		}),
	);
	if (week) {
		return { events } as Board;
	}
	const { year, type } = board.season;
	const calendar = board.leagues[0].calendar.map(({ label, value, entries }) => ({
		label,
		value,
		entries: entries?.map(({ label, value, startDate }) => ({ label, value, startDate })),
	}));
	return {
		events,
		season: { year, type },
		week: { number: board.week?.number },
		leagues: [{ calendar }],
	};
}
export function normalizeGame(
	game: Partial<GameState> & {
		plays?: Play[];
		drives?: { current?: { plays?: Play[] }; previous?: { plays?: Play[] }[] };
	},
): GameDetails {
	const status = game.header?.competitions?.[0]?.status?.type?.state;
	const teams = game.boxscore?.teams?.map(
		({
			homeAway,
			team: { id, abbreviation, color, displayName, location },
		}: {
			homeAway: string;
			team: Team;
		}) => ({ homeAway, team: { id, abbreviation, color, displayName, location } }),
	);
	const unique = new Map<string, Play>();
	for (const p of [
		...(game.drives?.previous ?? []).flatMap((d) => d.plays ?? []),
		...(game.plays ?? []),
		...(game.drives?.current?.plays ?? []),
	]) {
		const key = playKey(p);
		unique.set(key, { ...unique.get(key), ...p });
	}
	const plays = unique.size
		? [...unique.values()]
				.sort((a, b) => Number(a.sequenceNumber) - Number(b.sequenceNumber))
				.map((p) => replayPlay(p, game.entities?.athletes))
		: undefined;
	return { status, boxscore: { teams }, plays };
}
export async function request<T>(url: string, signal?: AbortSignal): Promise<T> {
	const timeout = AbortSignal.timeout(15000);
	const response = await fetch(url, {
		signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
		redirect: "error",
	});
	if (!response.ok) {
		throw Error("Could not load game data.");
	}
	return response.json();
}
