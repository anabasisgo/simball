const container = document.querySelector<HTMLElement>("#games");
if (!container) {
	throw new Error("Game list container not found.");
}

try {
	const response = await fetch("/api/games");
	if (!response.ok) {
		throw new Error("Could not load games.");
	}

	const data = await response.json();
	container.textContent = "";

	for (const game of data.events ?? []) {
		const row = document.createElement("p");
		const link = document.createElement("a");
		link.href = `/game/${encodeURIComponent(game.id)}`;
		link.textContent = `${game.name} — ${game.status?.type?.shortDetail ?? ""}`;
		row.append(link);
		container.append(row);
	}

	if (!container.childElementCount) {
		container.textContent = "No games found on the current scoreboard.";
	}
} catch (error) {
	container.textContent = error instanceof Error ? error.message : "Could not load games.";
}
