import { addAbortSignal, type Duplex } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { inflateSync } from "node:zlib";

import WebSocket, { createWebSocketStream } from "ws";

import type { CaptureRecord, GameState } from "./src/types";

type MessageId = string | number;

type DiscoveryHost = {
	ip: string;
	securePort: number;
	token: string;
};

type PayloadEnvelope = { ts?: string | number } & (
	| { "~c": 1; pl: string }
	| { "~c"?: 0; pl: unknown }
);

type FastcastMessage =
	| { op: "C"; rc: number; sid?: string }
	| { op: "S"; rc: number }
	| { op: "H"; pl?: string; mid?: MessageId }
	| { op: "P" | "R"; tc: string; mid: MessageId; pl: string | PayloadEnvelope };

// ESPN Fastcast is an undocumented service; its protocol may change.
const DISCOVERY_URL = "https://fastcast.semfs.engsvc.go.com/public/websockethost";
const INITIAL_RETRY_MS = 1000;
const MAX_RETRY_MS = 30000;
const REQUEST_TIMEOUT_MS = 15000;

const log = (message: string) => console.error(`[fastcast] ${message}`);
function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export async function streamGame(
	id: string,
	signal: AbortSignal,
	output: (record: CaptureRecord) => void,
) {
	const topic = `gp-football-nfl-${id}`;
	async function getJSON<T = unknown>(url: string | URL): Promise<T> {
		const response = await fetch(url, {
			signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
		});
		if (!response.ok) {
			throw new Error(`HTTP ${response.status} from ${new URL(url).host}`);
		}
		return response.json() as Promise<T>;
	}

	async function discoverSocketURL() {
		const host = await getJSON<DiscoveryHost>(DISCOVERY_URL);
		const url = new URL(
			`wss://${host.ip}:${host.securePort}/FastcastService/pubsub/profiles/12000`,
		);
		url.searchParams.set("TrafficManager-Token", host.token);
		return url;
	}

	function decodePayload(payload: string | PayloadEnvelope) {
		const envelope: PayloadEnvelope =
			typeof payload === "string" ? JSON.parse(payload) : payload;
		const data =
			envelope["~c"] === 1
				? JSON.parse(inflateSync(Buffer.from(envelope.pl, "base64")).toString("utf8"))
				: envelope.pl;
		return { timestamp: envelope.ts, data };
	}

	async function fetchCheckpoint(checkpointURL: string, messageId?: MessageId) {
		try {
			const url = new URL(checkpointURL);
			if (url.protocol !== "https:" || url.hostname !== "fcast.espncdn.com") {
				throw new Error("Unexpected checkpoint URL");
			}

			// Keep the ID so the server can order updates that arrive before the snapshot.
			if (messageId == null) {
				return;
			}
			const data = await getJSON<GameState>(url);
			output({ type: "checkpoint", topic, messageId, data });
		} catch (error) {
			log(`Checkpoint fetch failed: ${errorMessage(error)}`);
		}
	}

	function handleMessage(socket: WebSocket, message: FastcastMessage) {
		switch (message.op) {
			case "C":
				if (message.rc !== 200 || !message.sid) {
					throw new Error(`Connection rejected: ${JSON.stringify(message)}`);
				}
				socket.send(JSON.stringify({ op: "S", sid: message.sid, tc: topic }));
				return true;
			case "S":
				if (message.rc !== 200) {
					throw new Error(`Subscription rejected: ${JSON.stringify(message)}`);
				}
				log(`Subscribed to ${topic}; waiting for updates.`);
				break;
			case "H":
				if (message.pl) {
					void fetchCheckpoint(message.pl, message.mid);
				}
				break;
			case "P":
			case "R":
				output({
					type: message.op === "R" ? "replay" : "update",
					topic: message.tc,
					messageId: message.mid,
					...decodePayload(message.pl),
				});
				break;
		}
	}

	let retryMs = INITIAL_RETRY_MS;
	while (!signal.aborted) {
		let reason = "Disconnected";
		let stream: Duplex | undefined;
		try {
			const url = await discoverSocketURL();
			signal.throwIfAborted();

			const socket = new WebSocket(url, { origin: "https://www.espn.com" });
			// Object mode preserves message boundaries, even during bursts of updates.
			stream = addAbortSignal(
				signal,
				createWebSocketStream(socket, { readableObjectMode: true }),
			);
			// Stream writes wait for the WebSocket to open.
			stream.write(JSON.stringify({ op: "C" }));

			for await (const data of stream) {
				try {
					if (handleMessage(socket, JSON.parse(String(data)) as FastcastMessage)) {
						retryMs = INITIAL_RETRY_MS;
					}
				} catch (error) {
					log(`Message error: ${errorMessage(error)}`);
				}
			}
		} catch (error) {
			reason = errorMessage(error);
		} finally {
			stream?.destroy();
		}

		if (signal.aborted) {
			return;
		}
		log(`${reason}; retrying in ${retryMs / 1000}s.`);
		await delay(retryMs, undefined, { signal }).catch(() => {});
		retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
	}
}
