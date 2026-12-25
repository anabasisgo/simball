import { request, normalizeGame, validId, type GameDetails } from "./data";
import { createFeed } from "./feed";
import type { GameState, LiveUpdate, PatchOperation } from "./types";

type Envelope = { "~c"?: number; pl: string | PatchOperation[] };
export async function decode(payload: string | Envelope): Promise<PatchOperation[]> {
	const envelope: Envelope = typeof payload === "string" ? JSON.parse(payload) : payload;
	if (envelope["~c"] !== 1) {
		return envelope.pl as PatchOperation[];
	}
	const bytes = Uint8Array.from(atob(String(envelope.pl)), (c) => c.charCodeAt(0));
	const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
	return new Response(stream).json();
}

export async function subscribe(
	id: string,
	signal: AbortSignal,
	emit: (update: LiveUpdate, details?: GameDetails) => void,
) {
	if (!validId.test(id)) {
		throw Error("Invalid game");
	}
	const topic = "gp-football-nfl-" + id;
	let delay = 1000;
	while (!signal.aborted) {
		const attempt = new AbortController();
		const active = AbortSignal.any([signal, attempt.signal]);
		const feed = createFeed();
		let socket: WebSocket | undefined;
		const watchdog = setTimeout(() => attempt.abort(), 30000);
		try {
			const host = await request<{ ip: string; securePort: number; token: string }>(
				"https://fastcast.semfs.engsvc.go.com/public/websockethost",
				active,
			);
			active.throwIfAborted();
			const url = new URL(
				`wss://${host.ip}:${host.securePort}/FastcastService/pubsub/profiles/12000`,
			);
			url.searchParams.set("TrafficManager-Token", host.token);
			const ws = (socket = new WebSocket(url));
			const stop = () => attempt.abort();
			ws.onerror = ws.onclose = stop;
			ws.onopen = () => ws.send(JSON.stringify({ op: "C" }));
			async function checkpoint(path: string, messageId: number) {
				const url = new URL(path);
				if (url.origin !== "https://fcast.espncdn.com" || messageId == null) {
					throw Error("Invalid checkpoint");
				}
				const data = await request<GameState>(url.href, active);
				active.throwIfAborted();
				if (!data.entities?.plays) {
					throw Error("Incomplete checkpoint");
				}
				const update = feed.push({ type: "checkpoint", topic, messageId, data });
				clearTimeout(watchdog);
				delay = 1000;
				if (update) {
					emit(update, normalizeGame(data));
				}
			}
			let ordered = Promise.resolve();
			ws.onmessage = (event) => {
				ordered = ordered
					.then(async () => {
						if (active.aborted) {
							return;
						}
						const m = JSON.parse(event.data);
						switch (m.op) {
							case "C":
								if (m.rc !== 200 || !m.sid) {
									return stop();
								}
								ws.send(JSON.stringify({ op: "S", sid: m.sid, tc: topic }));
								break;
							case "S":
								if (m.rc !== 200) {
									stop();
								}
								break;
							case "H":
								if (m.pl) {
									void checkpoint(m.pl, m.mid).catch(stop);
								}
								break;
							case "P":
							case "R": {
								if (m.tc !== topic) {
									return;
								}
								const data = await decode(m.pl);
								if (active.aborted) {
									return;
								}
								const update = feed.push({
									type: "update",
									topic,
									messageId: m.mid,
									data,
								});
								if (update) {
									emit(update);
								}
							}
						}
					})
					.catch(stop);
			};
			await new Promise<void>((resolve) =>
				active.addEventListener("abort", () => resolve(), { once: true }),
			);
		} catch {
			/* Discovery and socket failures share the retry policy. */
		} finally {
			clearTimeout(watchdog);
			attempt.abort();
			socket?.close();
		}
		if (signal.aborted) {
			return;
		}
		await new Promise<void>((resolve) => {
			function done() {
				clearTimeout(timer);
				signal.removeEventListener("abort", done);
				resolve();
			}
			const timer = setTimeout(done, delay);
			signal.addEventListener("abort", done, { once: true });
		});
		delay = Math.min(delay * 2, 30000);
	}
}
