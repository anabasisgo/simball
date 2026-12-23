import { createIcon } from "./icons";
import { playSituation } from "./simulation";
import type { Play, Team } from "./types";

type Sound = "crowd" | "cheer" | "boo" | "grunt";

export function createStadiumAudio(home: Team) {
	const button = document.querySelector<HTMLButtonElement>("#sound-toggle")!;
	const volume = document.querySelector<HTMLInputElement>("#sound-volume")!;
	const status = document.querySelector<HTMLOutputElement>("#sound-status")!;
	let context: AudioContext | undefined;
	let master: GainNode;
	let enabled = false;
	let playing = false;
	let bed: AudioBufferSourceNode | undefined;
	let selected: Play | undefined;
	let last = 0;
	const fired = new Set<string>();
	const buffers = new Map<Sound, AudioBuffer>();
	const active = new Set<AudioBufferSourceNode>();

	function renderMuteButton() {
		const label = enabled ? "Mute" : "Unmute";
		button.replaceChildren(createIcon(enabled ? "volumeOff" : "volume"), label);
		button.setAttribute("aria-pressed", String(!enabled));
		button.setAttribute("aria-label", `${label} stadium audio`);
		button.title = `${label} stadium audio`;
	}
	renderMuteButton();

	function stop() {
		for (const source of active) {
			source.stop();
		}
		active.clear();
		bed = undefined;
	}
	function sound(name: Sound, gain: number, rate = 1, duration?: number) {
		if (!enabled || !playing || document.hidden || !context || context.state !== "running") {
			return;
		}
		const buffer = buffers.get(name);
		if (!buffer) {
			return;
		}
		const source = context.createBufferSource();
		const level = context.createGain();
		source.buffer = buffer;
		source.playbackRate.value = rate;
		source.loop = name === "crowd";
		const now = context.currentTime;
		level.gain.setValueAtTime(0, now);
		level.gain.linearRampToValueAtTime(gain, now + (source.loop ? 0.8 : 0.035));
		if (duration) {
			level.gain.setValueAtTime(gain, now + Math.max(0.04, duration - 0.5));
			level.gain.linearRampToValueAtTime(0, now + duration);
		}
		source.connect(level).connect(master);
		source.onended = () => {
			active.delete(source);
			source.disconnect();
			level.disconnect();
		};
		active.add(source);
		source.start();
		if (duration) {
			source.stop(now + duration);
		}
		if (source.loop) {
			bed = source;
		}
	}
	button.addEventListener("click", async () => {
		if (enabled) {
			enabled = false;
			stop();
			renderMuteButton();
			status.textContent = "";
			return;
		}
		button.disabled = true;
		status.textContent = "Loading stadium audio…";
		try {
			context ??= new AudioContext();
			await context.resume();
			if (!master) {
				master = context.createGain();
				master.gain.value = Number(volume.value) / 100;
				const compressor = context.createDynamicsCompressor();
				master.connect(compressor).connect(context.destination);
			}
			await Promise.all(
				(["crowd", "cheer", "boo", "grunt"] as Sound[]).map(async (name) => {
					if (buffers.has(name)) {
						return;
					}
					const response = await fetch(
						`${import.meta.env.BASE_URL}assets/audio/${name}.mp3`,
					);
					if (!response.ok) {
						throw new Error(`Audio HTTP ${response.status}`);
					}
					let decoded = await context!.decodeAudioData(await response.arrayBuffer());
					if (name === "crowd") {
						const fade = Math.floor(decoded.sampleRate * 1.5);
						const length = decoded.length - fade;
						const loop = context!.createBuffer(
							decoded.numberOfChannels,
							length,
							decoded.sampleRate,
						);
						for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
							const input = decoded.getChannelData(channel),
								output = loop.getChannelData(channel);
							for (let i = 0; i < length; i++) {
								const blend = Math.max(0, (i - (length - fade)) / fade);
								output[i] =
									input[i + fade] * (1 - blend) +
									(input[i - (length - fade)] || 0) * blend;
							}
						}
						decoded = loop;
					}
					buffers.set(name, decoded);
				}),
			);
			enabled = true;
			renderMuteButton();
			status.textContent = playing ? "" : "Audio plays with the replay";
		} catch (error) {
			console.error("Stadium audio:", error);
			status.textContent = "Audio unavailable. Try again.";
		} finally {
			button.disabled = false;
		}
	});
	volume.addEventListener("input", () => {
		if (context && master) {
			master.gain.setTargetAtTime(Number(volume.value) / 100, context.currentTime, 0.05);
		}
	});
	document.addEventListener("visibilitychange", () => {
		if (document.hidden) {
			stop();
		}
	});
	return {
		update(play: Play, progress: number, running: boolean) {
			if (selected !== play || progress < last) {
				stop();
				fired.clear();
				selected = play;
				last = 0;
			}
			playing = running;
			if (!running || document.hidden) {
				stop();
				last = progress;
				return;
			}
			if (enabled && !bed) {
				sound("crowd", 0.27);
				status.textContent = "";
			}
			const s = playSituation(play);
			const cue = (id: string, at: number, action: () => void) => {
				if (progress >= at && last < at && !fired.has(id)) {
					fired.add(id);
					action();
				}
			};
			if (!s.event && !s.kick) {
				cue("set", 0.045, () => sound("grunt", 0.5, 0.85));
				cue("snap", 0.125, () => sound("grunt", 0.65, 1.15));
				cue("contact", 0.29, () => sound("grunt", 0.5, 0.95));
				if (!s.incomplete) {
					cue("tackle", 0.85, () => sound("grunt", 0.85, 0.8));
				}
			}
			if (!s.event) {
				cue("reaction", 0.74, () => {
					const ref = play.start?.team ?? play.team;
					const homePossession = String(ref?.$key ?? ref?.id) === String(home.id);
					const bad =
						s.incomplete ||
						/interception|fumble|sack|missed/.test(play.type?.slug || "") ||
						s.end < s.start;
					const cheer = homePossession ? !bad : bad;
					const big =
						/touchdown|interception|fumble/.test(play.type?.slug || "") ||
						Math.abs(s.end - s.start) > 18;
					sound(cheer ? "cheer" : "boo", big ? 0.9 : 0.5, 1, big ? 6 : 3);
				});
			}
			last = progress;
		},
	};
}
