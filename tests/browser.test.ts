import assert from "node:assert/strict";
import test from "node:test";
import { deflateSync } from "node:zlib";

import { decode, subscribe } from "../src/browserStream";
import { cachedGame, deduplicate, usable } from "../src/cache";
import { normalizeGame } from "../src/data";

test("plain and deflated patches decode identically", async () => {
	const pl = [{ op: "replace", path: "/score", value: 7 }];
	assert.deepEqual(await decode(JSON.stringify({ pl })), pl);
	assert.deepEqual(
		await decode({ "~c": 1, pl: deflateSync(JSON.stringify(pl)).toString("base64") }),
		pl,
	);
});

test("completed drives use the same projection as summary plays", () => {
	const plays = [{ sequenceNumber: 1, extra: true }];
	const header = { competitions: [{ status: { type: { state: "post" } } }] };
	const game = normalizeGame({ header, plays });
	assert.deepEqual(game, normalizeGame({ header, drives: { previous: [{ plays }] } }));
	assert.equal("extra" in game.plays![0], false);
});

test(
	"failed checkpoint reconnects and cancellation closes the replacement socket",
	{ timeout: 5000 },
	async (t) => {
		const original = globalThis.WebSocket;
		let closed = 0;
		class Socket {
			onmessage!: (event: { data: string }) => void;
			constructor() {
				queueMicrotask(() =>
					this.onmessage({
						data: JSON.stringify({
							op: "H",
							pl: "https://fcast.espncdn.com/checkpoint",
							mid: 2,
						}),
					}),
				);
			}
			close() {
				closed++;
			}
		}
		globalThis.WebSocket = Socket as unknown as typeof WebSocket;
		t.after(() => {
			globalThis.WebSocket = original;
		});
		t.mock.method(globalThis, "fetch", async (url: string) => {
			if (url.endsWith("websockethost")) {
				return Response.json({ ip: "example.org", securePort: 443, token: "" });
			}
			return closed
				? Response.json({ entities: { plays: { one: { sequenceNumber: 1 } } } })
				: new Response(null, { status: 503 });
		});
		const controller = new AbortController();
		let count = 0;
		await subscribe("123", controller.signal, (update) => {
			count = update.plays.length;
			controller.abort();
		});
		assert.equal(count, 1);
		assert.equal(closed, 2);
	},
);

test("unavailable storage falls back to one request for concurrent readers", async () => {
	let calls = 0;
	const get = deduplicate((id) =>
		cachedGame(id, async () => {
			calls++;
			return { status: "post", plays: [{ sequenceNumber: 1 }] };
		}),
	);
	await Promise.all([get("1"), get("1")]);
	assert.equal(calls, 1);
	await get("1");
	assert.equal(calls, 2);
});
test("expired or incomplete replays cannot be reused", () => {
	const teams = ["home", "away"].map((homeAway) => ({
		homeAway,
		team: { id: homeAway, abbreviation: "T" },
	}));
	const entry = {
		id: "1",
		used: 1,
		expires: Date.now() + 10000,
		game: { status: "post", plays: [{ sequenceNumber: 1 }], boxscore: { teams } },
	};
	assert.ok(usable(entry));
	assert.ok(!usable({ ...entry, expires: 1 }));
	assert.ok(!usable({ ...entry, game: {} }));
});
