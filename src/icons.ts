import fullscreen from "@tabler/icons/outline/maximize.svg?raw";
import pause from "@tabler/icons/outline/player-pause.svg?raw";
import play from "@tabler/icons/outline/player-play.svg?raw";
import previous from "@tabler/icons/outline/player-skip-back.svg?raw";
import next from "@tabler/icons/outline/player-skip-forward.svg?raw";
import forward from "@tabler/icons/outline/player-track-next.svg?raw";
import reset from "@tabler/icons/outline/rotate.svg?raw";
import volumeOff from "@tabler/icons/outline/volume-off.svg?raw";
import volume from "@tabler/icons/outline/volume.svg?raw";

const icons = { fullscreen, forward, previous, play, pause, next, reset, volume, volumeOff };

export function createIcon(name: keyof typeof icons): SVGSVGElement {
	const template = document.createElement("template");
	template.innerHTML = icons[name];
	const svg = template.content.querySelector("svg")!;
	svg.setAttribute("aria-hidden", "true");
	svg.setAttribute("focusable", "false");
	return svg;
}
