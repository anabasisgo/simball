import { request, type GameProvider } from "./data";
import type { LiveUpdate } from "./types";
export const provider: GameProvider = {
	getScoreboard: (week) => request(week ? `/api/games?week=${week}` : "/api/games"),
	getGame: (id, signal) => request("/api/game/" + id, signal),
	subscribe(id, signal, onUpdate) {
		return new Promise<void>((resolve) => {
			let timer: ReturnType<typeof setTimeout>;
			let socket: WebSocket;
			function stop() {
				clearTimeout(timer);
				socket?.close();
				resolve();
			}
			function connect() {
				if (signal.aborted) {
					return stop();
				}
				const url = new URL(`/ws/game/${id}`, location.href);
				url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
				socket = new WebSocket(url);
				let snapshot = true;
				socket.onmessage = (event) => {
					if (signal.aborted) {
						return;
					}
					const update: LiveUpdate = JSON.parse(event.data);
					if (snapshot) {
						update.snapshot = true;
					}
					snapshot = false;
					onUpdate(update);
				};
				socket.onclose = () => {
					if (!signal.aborted) {
						timer = setTimeout(connect, 2000);
					}
				};
			}
			signal.addEventListener("abort", stop, { once: true });
			connect();
		});
	},
};
