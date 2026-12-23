import { createIcon } from "./icons";
import { playSituation, playTiming, playDuration } from "./simulation";
import type { Play, Team } from "./types";

const sounds = [
	"crowd",
	"cheer",
	"boo",
	"grunt",
	"step",
	"pad",
	"ground",
	"snap",
	"hit",
	"hut",
] as const;
type Sound = (typeof sounds)[number];

export function createStadiumAudio(home: Team) {
	const button = document.querySelector<HTMLButtonElement>("#sound-toggle")!;
	const volume = document.querySelector<HTMLInputElement>("#sound-volume")!;
	const status = document.querySelector<HTMLOutputElement>("#sound-status")!;
	let context: AudioContext | undefined;
	let master: GainNode;
	let enabled = false;
	let playing = false;
	let bed: AudioBufferSourceNode | undefined;
	let selected: Play["sequenceNumber"] | undefined;
	let last = 0;
	const fired = new Set<string>();
	const buffers = new Map<Sound, AudioBuffer>();
	const reactions = new Set<AudioBufferSourceNode>();
	const active = new Map<AudioBufferSourceNode, GainNode>();

	function renderMuteButton() {
		const label = enabled ? "Mute" : "Unmute";
		button.classList.toggle("sound-on", enabled);
		button.replaceChildren(createIcon(enabled ? "volume" : "volumeOff"), label);
		button.setAttribute("aria-label", `${label} stadium audio`);
		button.title = `${label} stadium audio`;
	}
	renderMuteButton();

	function stop(seconds = 0.2, keepCrowd = false) {
		if (!context) {
			return;
		}
		const now = context.currentTime;
		for (const [source, level] of active) {
			if (keepCrowd && source === bed) {
				continue;
			}
			const fade = keepCrowd && reactions.has(source) ? 1.25 : seconds;
			const gain = level.gain;
			if (gain.cancelAndHoldAtTime) {
				gain.cancelAndHoldAtTime(now);
			} else {
				const current = gain.value;
				gain.cancelScheduledValues(now);
				gain.setValueAtTime(current, now);
			}
			gain.linearRampToValueAtTime(0, now + fade);
			source.stop(now + fade);
			if (!keepCrowd) {
				active.delete(source);
			}
		}
		if (!keepCrowd) {
			bed = undefined;
		}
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
		level.gain.linearRampToValueAtTime(
			gain,
			now + (source.loop ? 1.5 : name === "cheer" || name === "boo" ? 0.24 : 0.004),
		);
		if (!source.loop) {
			duration = Math.min(duration ?? Infinity, buffer.duration / rate);
			const tail = name === "cheer" || name === "boo" ? 1.5 : 0.085;
			level.gain.setValueAtTime(gain, now + Math.max(duration * 0.5, duration - tail));
			level.gain.linearRampToValueAtTime(0, now + duration);
		}
		source.connect(level).connect(master);
		if (name === "cheer" || name === "boo") {
			reactions.add(source);
		}
		source.onended = () => {
			reactions.delete(source);
			active.delete(source);
			source.disconnect();
			level.disconnect();
		};
		active.set(source, level);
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
			stop(0.08);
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
			await Promise.allSettled(
				sounds.map(async (name) => {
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
			if (!buffers.size) {
				throw new Error("No playable sounds");
			}
			enabled = true;
			renderMuteButton();
			status.textContent = playing ? "" : "Press Play to hear stadium audio.";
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
		update(play: Play, progress: number, running: boolean, transitioning = false) {
			if (selected !== play.sequenceNumber || progress < last) {
				stop(0.18, true);
				fired.clear();
				selected = play.sequenceNumber;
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
			if (transitioning) {
				return;
			}
			const timing = playTiming(play);
			const s = playSituation(play);
			const cue = (id: string, at: number, action: () => void) => {
				if (progress >= at && last < at && !fired.has(id)) {
					fired.add(id);
					action();
				}
			};
			if (!s.event && !s.kick) {
				cue("hut", 0.15 - 0.35 / playDuration(play), () => sound("hut", 0.62));
				cue("snap", timing.snap, () => sound("snap", 0.42));
				cue("block", 0.29, () => sound("pad", 0.34));
				if (s.pass && !s.incomplete) {
					cue("catch", timing.arrival, () => sound("pad", 0.38, 1.16));
				}
				if (timing.contact !== null) {
					cue("tackle", timing.contact, () => {
						sound("hit", 0.72, 0.91);
						sound("grunt", 0.38, 0.95);
					});
					cue("land", timing.ground, () => sound("ground", 0.81));
				}
				if (!s.incomplete && !s.sack) {
					const stride = 0.25 / Math.max(3, Math.abs(s.end - s.start) + 4);
					const step = Math.floor((progress - (s.pass ? timing.arrival : 0.28)) / stride);
					if (step >= 0 && progress < (timing.contact ?? 0.91) && step % 5 === 0) {
						cue("step" + step, (s.pass ? timing.arrival : 0.28) + step * stride, () =>
							sound("step", 0.14, step % 2 ? 1.06 : 0.94),
						);
					}
				}
			}
			if (!s.event) {
				cue("reaction", s.incomplete ? timing.arrival : (timing.contact ?? 0.8), () => {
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
