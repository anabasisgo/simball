import { spawn, type ChildProcess } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";

import { getRequestListener } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { createServer as createViteServer } from "vite";
import { WebSocketServer } from "ws";

const app = new Hono();
const ESPN_API = "https://site.api.espn.com/apis/site/v2/sports/football/nfl";

async function fetchEspn(path: string) {
	const response = await fetch(`${ESPN_API}${path}`, { signal: AbortSignal.timeout(15000) });
	if (!response.ok) throw new Error(`ESPN returned ${response.status}`);
	return response.json();
}

app.get("/api/games", async (c) => {
	try {
		return c.json(await fetchEspn("/scoreboard"));
	} catch {
		return c.json({ error: "ESPN scoreboard unavailable" }, 502);
	}
});

app.get("/api/game/:id", async (c) => {
	if (!/^\d+$/.test(c.req.param("id"))) return c.json({ error: "Invalid game ID" }, 400);
	try {
		return c.json(await fetchEspn(`/summary?event=${c.req.param("id")}`));
	} catch {
		return c.json({ error: "Game unavailable" }, 502);
	}
});

const production = process.env.NODE_ENV === "production";
const vite = production
	? null
	: await createViteServer({ server: { middlewareMode: true }, appType: "custom" });
const manifest = production
	? (JSON.parse(await readFile("dist/.vite/manifest.json", "utf8")) as Record<
			string,
			{ file: string }
		>)
	: null;
const gamesScript = manifest ? `/${manifest["src/games.ts"].file}` : "/src/games.ts";

app.get("/", (c) =>
	c.html(
		`<!doctype html>
<html lang="en">
	<head>
		<meta charset="utf-8">
		<meta name="viewport" content="width=device-width, initial-scale=1">
		<title>Simball games</title>
	</head>
	<body>
		<main>
			<h1>Simball</h1>
			<h2>NFL games</h2>
			<div id="games">Loading games…</div>
		</main>
		<script type="module" src="${gamesScript}"></script>
	</body>
</html>`,
	),
);

app.get("/game/:id", async (c) => {
	if (!/^\d+$/.test(c.req.param("id"))) return c.notFound();
	let html = await readFile(production ? "dist/index.html" : "index.html", "utf8");
	if (vite) html = await vite.transformIndexHtml(c.req.path, html);
	return c.html(html);
});

if (production) app.use("/*", serveStatic({ root: "./dist" }));

const listener = getRequestListener(app.fetch);
const server = createServer((req, res) => {
	if (vite && !/^\/(api(?:\/|$)|game\/|$)/.test(req.url || "/"))
		vite.middlewares(req, res, () => listener(req, res));
	else listener(req, res);
});
server.listen(Number(process.env.PORT || 3000), () =>
	console.log(`Listening on port ${process.env.PORT || 3000}`),
);

const sockets = new WebSocketServer({ noServer: true });
const streams = new Map<
	string,
	{ child: ChildProcess; clients: Set<import("ws").WebSocket>; records: string[] }
>();

server.on("upgrade", (request, socket, head) => {
	const match = /^\/ws\/game\/(\d+)$/.exec(
		new URL(request.url || "/", "http://localhost").pathname,
	);
	if (!match) return;
	sockets.handleUpgrade(request, socket, head, (ws) => {
		const id = match[1];
		let stream = streams.get(id);
		if (!stream) {
			const child = spawn(process.execPath, ["--import", "tsx", "main.ts", id], {
				stdio: ["ignore", "pipe", "inherit"],
			});
			stream = { child, clients: new Set(), records: [] };
			streams.set(id, stream);
			let buffer = "";
			child.stdout!.setEncoding("utf8");
			child.stdout!.on("data", (chunk: string) => {
				buffer += chunk;
				const lines = buffer.split("\n");
				buffer = lines.pop()!;
				for (const line of lines) {
					if (!line) continue;
					stream!.records.push(line);
					for (const client of stream!.clients)
						if (client.readyState === 1) client.send(line);
				}
			});
			child.on("exit", () => {
				for (const client of stream!.clients) client.close();
				if (streams.get(id) === stream) streams.delete(id);
			});
		}
		stream.clients.add(ws);
		for (const record of stream.records) ws.send(record);
		ws.on("close", () => {
			stream!.clients.delete(ws);
			if (!stream!.clients.size) {
				streams.delete(id);
				stream!.child.kill();
			}
		});
	});
});
