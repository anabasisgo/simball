import type { GameDetails, Board } from "./data";
const day = 86400000;
export function deduplicate<T>(load: (key: string, signal?: AbortSignal) => Promise<T>) {
	const pending = new Map<string, Promise<T>>();
	return (key = "", signal?: AbortSignal) => {
		let task = pending.get(key);
		if (!task) {
			task = load(key, signal).finally(() => pending.delete(key));
			pending.set(key, task);
		}
		return task;
	};
}

export async function cachedBoard(week: string, load: () => Promise<Board>) {
	const key = "simball:board:" + week;
	try {
		const cached = JSON.parse(localStorage.getItem(key) ?? "null");
		if (
			cached?.expires > Date.now() &&
			Array.isArray(cached.board.events) &&
			(week || cached.board.leagues?.[0]?.calendar)
		) {
			return cached.board as Board;
		}
	} catch {
		/* Storage may be disabled. */
	}
	const board = await load();
	const complete =
		week && board.events.length && board.events.every((e) => e.status.type.state === "post");
	try {
		localStorage.setItem(
			key,
			JSON.stringify({ expires: Date.now() + (complete ? day : 60000), board }),
		);
	} catch {
		/* Best effort. */
	}
	return board;
}

type Entry = { id: string; game: GameDetails; expires: number; used: number };
export function usable(entry?: Entry) {
	const game = entry?.game;
	return (
		entry &&
		entry.expires > Date.now() &&
		game?.status === "post" &&
		Array.isArray(game.plays) &&
		game.plays.length > 0 &&
		game.plays.every((p) => p?.sequenceNumber != null) &&
		Array.isArray(game.boxscore?.teams) &&
		["home", "away"].every((side) =>
			game.boxscore?.teams?.some((t) => t?.homeAway === side && t.team?.abbreviation),
		)
	);
}

function access(id: string, game?: GameDetails) {
	return new Promise<GameDetails | undefined>((resolve, reject) => {
		const open = indexedDB.open("simball", 1);
		open.onupgradeneeded = () =>
			open.result.createObjectStore("games", { keyPath: "id" }).createIndex("used", "used");
		open.onerror = open.onblocked = () => reject(Error("Storage unavailable"));
		open.onsuccess = () => {
			const db = open.result;
			const tx = db.transaction("games", "readwrite");
			db.close();
			const store = tx.objectStore("games");
			let hit: GameDetails | undefined;
			tx.onabort = () => reject(tx.error);
			tx.oncomplete = () => resolve(hit);
			const used = Date.now();
			if (game) {
				store.put({ id, game, used, expires: used + 7 * day });
				const cursor = store.index("used").openKeyCursor(null, "prev");
				let count = 0;
				cursor.onsuccess = () => {
					const row = cursor.result;
					if (!row) {
						return;
					}
					if (++count > 25) {
						store.delete(row.primaryKey);
					}
					row.continue();
				};
			} else {
				const read = store.get(id);
				read.onsuccess = () => {
					const entry: Entry = read.result;
					if (usable(entry)) {
						hit = entry.game;
						store.put({ ...entry, used });
					} else if (entry) {
						store.delete(id);
					}
				};
			}
		};
	});
}
export async function cachedGame(id: string, load: () => Promise<GameDetails>) {
	const hit = await access(id).catch(() => undefined);
	if (hit) {
		return hit;
	}
	const game = await load();
	if (game.status === "post" && game.plays?.length) {
		await access(id, game).catch(() => undefined);
	}
	return game;
}
