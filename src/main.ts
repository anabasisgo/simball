import "@fontsource-variable/akt";
import "./style.css";
import { createStadiumAudio } from "./audio";
import { parseCapture } from "./capture";
import { createField } from "./field";
import { startReplay } from "./replay";
import { createReplayUI } from "./ui";

async function init() {
	const ui = createReplayUI();
	try {
		const response = await fetch(`${import.meta.env.BASE_URL}file.jsonl`);
		if (!response.ok) throw new Error(`Could not load game data (HTTP ${response.status}).`);
		const { state, plays } = parseCapture(await response.text());
		const teams = state.boxscore?.teams ?? [];
		const away = teams.find((entry) => entry.homeAway === "away")?.team;
		const home = teams.find((entry) => entry.homeAway === "home")?.team;
		if (!away || !home)
			throw new Error("The checkpoint is missing home or away team information.");
		ui.setTeam("away", away);
		ui.setTeam("home", home);
		const field = await createField(ui.canvas, away, home);
		startReplay(plays, field, ui, createStadiumAudio(home));
	} catch (error) {
		console.error(error);
		ui.fail(error instanceof Error ? error.message : "An unexpected error occurred.");
	}
}

void init();
