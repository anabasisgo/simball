import { readFile } from "node:fs/promises";
import { createServer } from "node:http";

import { getRequestListener } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { createServer as createViteServer } from "vite";
import { WebSocket, WebSocketServer } from "ws";

import { streamGame } from "./fastcast";
import { normalizeBoard, normalizeGame, validWeek, validId, type Board } from "./src/data";
import { createFeed } from "./src/feed";
const app = new Hono();
const ESPN_API = "https://site.api.espn.com/apis/site/v2/sports/football/nfl";

async function fetchEspn(path: string) {
	const response = await fetch(`${ESPN_API}${path}`, { signal: AbortSignal.timeout(15000) });
	if (!response.ok) {
		throw new Error(`ESPN returned ${response.status}`);
	}
	return response.json();
}

app.get("/api/games", async (c) => {
	const week = c.req.query("week");
	if (week !== undefined && !validWeek.test(week)) {
		return c.json({ error: "Invalid NFL week" }, 400);
	}
	const [year, type, number] = week?.split("-") ?? [];
	const query = week ? `?dates=${year}&seasontype=${type}&week=${number}` : "";
	try {
		const board: Board = await fetchEspn("/scoreboard" + query);
		return c.json(normalizeBoard(board, week));
	} catch {
		return c.json({ error: "ESPN scoreboard unavailable" }, 502);
	}
});

app.get("/api/game/:id", async (c) => {
	if (!validId.test(c.req.param("id"))) {
		return c.json({ error: "Invalid game ID" }, 400);
	}
	try {
		const game = await fetchEspn(`/summary?event=${c.req.param("id")}`);
		return c.json(normalizeGame(game));
	} catch {
		return c.json({ error: "Game unavailable" }, 502);
	}
});

const production = process.env.NODE_ENV === "production";
const vite = production
	? null
	: await createViteServer({ server: { middlewareMode: true }, appType: "custom" });
async function page(file: string, path: string) {
	const html = await readFile(production ? "dist/" + file : file, "utf8");
	return vite ? vite.transformIndexHtml(path, html) : html;
}

app.get("/", async (c) => c.html(await page("games.html", "/")));
app.get("/game/:id", async (c) => {
	if (!validId.test(c.req.param("id"))) {
		return c.notFound();
	}
	return c.html(await page("index.html", c.req.path));
});

if (production) {
	app.use("/*", serveStatic({ root: "./dist" }));
}

const listener = getRequestListener(app.fetch);
const server = createServer((req, res) => {
	if (vite && !/^\/(api(?:\/|$)|game\/|$)/.test(req.url || "/")) {
		vite.middlewares(req, res, () => listener(req, res));
	} else {
		listener(req, res);
	}
});
server.listen(Number(process.env.PORT || 3000), () =>
	console.log(`Listening on port ${process.env.PORT || 3000}`),
);

const sockets = new WebSocketServer({ noServer: true });
const streams = new Map<string, ReturnType<typeof openStream>>();

function openStream(id: string) {
	const clients = new Set<WebSocket>();
	const feed = createFeed();
	const controller = new AbortController();
	const stream = { controller, clients, feed };
	void streamGame(id, controller.signal, (record) => {
		const update = feed.push(record);
		if (!update) {
			return;
		}
		const line = JSON.stringify(update);
		for (const client of clients) {
			if (client.readyState === WebSocket.OPEN) {
				client.send(line);
			}
		}
	}).catch((error) => {
		console.error(error);
		for (const client of clients) {
			client.close();
		}
	});
	streams.set(id, stream);
	return stream;
}

server.on("upgrade", (request, socket, head) => {
	const match = /^\/ws\/game\/(\d+)$/.exec(
		new URL(request.url || "/", "http://localhost").pathname,
	);
	if (!match) {
		return socket.destroy();
	}
	sockets.handleUpgrade(request, socket, head, (ws) => {
		const id = match[1];
		const stream = streams.get(id) ?? openStream(id);
		stream.clients.add(ws);
		const snapshot = stream.feed.snapshot();
		if (snapshot) {
			ws.send(JSON.stringify(snapshot));
		}
		ws.on("close", () => {
			stream.clients.delete(ws);
			if (!stream.clients.size && streams.get(id) === stream) {
				streams.delete(id);
				stream.controller.abort();
			}
		});
	});
});
