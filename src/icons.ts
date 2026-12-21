import pause from "@tabler/icons/outline/player-pause.svg?raw";
import play from "@tabler/icons/outline/player-play.svg?raw";
import previous from "@tabler/icons/outline/player-skip-back.svg?raw";
import next from "@tabler/icons/outline/player-skip-forward.svg?raw";
import reset from "@tabler/icons/outline/rotate.svg?raw";

const icons = { previous, play, pause, next, reset };

export function createIcon(name: keyof typeof icons): SVGSVGElement {
	const template = document.createElement("template");
	template.innerHTML = icons[name];
	const svg = template.content.querySelector("svg")!;
	svg.setAttribute("aria-hidden", "true");
	svg.setAttribute("focusable", "false");
	return svg;
}
