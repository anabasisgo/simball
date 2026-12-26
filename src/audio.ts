import { crowdResponse } from "./crowd";
import { createIcon } from "./icons";
import { playSituation, playTiming, playDuration } from "./simulation";
import type { Play, Team } from "./types";

const sounds = [
	"crowd",
	"cheer",
	"clap",
	"boo",
	"aww",
	"grunt",
	"step",
	"pad",
	"ground",
	"snap",
	"hit",
] as const;
type Sound = (typeof sounds)[number];

export function createStadiumAudio(home: Team) {
	const button = document.querySelector<HTMLButtonElement>("#sound-toggle")!;
	const volume = document.querySelector<HTMLInputElement>("#sound-volume")!;
	const status = document.querySelector<HTMLOutputElement>("#sound-status")!;
	let context: AudioContext | undefined;
	let master: GainNode;
	let field: BiquadFilterNode;
	let impacts: DynamicsCompressorNode;
	let crowd: BiquadFilterNode;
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
		if (name === "cheer") {
			gain *= 1.3;
		}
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
			now + (source.loop ? 1.5 : name === "cheer" || name === "boo" ? 0.54 : 0.006),
		);
		if (!source.loop) {
			duration = Math.min(duration ?? Infinity, buffer.duration / rate);
			const tail = name === "cheer" || name === "boo" ? 1.5 : 0.085;
			level.gain.setValueAtTime(gain, now + Math.max(duration * 0.5, duration - tail));
			level.gain.linearRampToValueAtTime(0, now + duration);
		}
		const reaction = name === "cheer" || name === "boo" || name === "aww" || name === "clap";
		const audience = source.loop || reaction;
		const contact = name === "step" || name === "pad" || name === "hit" || name === "ground";
		source.connect(level).connect(audience ? crowd : contact ? impacts : field);
		if (reaction) {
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
				// Round only the highest peaks without turning down subsequent crowd samples.
				const peaks = context.createWaveShaper();
				peaks.curve = Float32Array.from({ length: 4097 }, (_, i) => {
					const x = i / 2048 - 1;
					const excess = Math.abs(x) - 0.8;
					return excess <= 0 ? x : Math.sign(x) * (0.8 + 0.18 * Math.tanh(excess / 0.18));
				});
				master.connect(peaks).connect(context.destination);
				crowd = context.createBiquadFilter();
				crowd.type = "lowpass";
				crowd.frequency.value = 2400;
				crowd.Q.value = -3;
				crowd.connect(master);
				// Roll off close-mic transients and give field effects a shared stadium reflection.
				field = context.createBiquadFilter();
				field.frequency.value = 4800;
				field.Q.value = -3;
				field.connect(master);
				impacts = context.createDynamicsCompressor();
				impacts.threshold.value = -14;
				impacts.knee.value = 6;
				impacts.ratio.value = 4;
				impacts.attack.value = 0.003;
				impacts.release.value = 0.08;
				impacts.connect(field);
				for (const [seconds, amount] of [
					[0.046, 0.16],
					[0.093, 0.085],
					[0.157, 0.04],
				]) {
					const delay = context.createDelay();
					delay.delayTime.value = seconds;
					const reflection = context.createGain();
					reflection.gain.value = amount;
					field.connect(delay).connect(reflection).connect(master);
				}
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
							output.set(input.subarray(fade));
							// Equal-power crossfade keeps the crowd level steady at the loop boundary.
							for (let i = 0; i < fade; i++) {
								const angle = ((i / fade) * Math.PI) / 2;
								const tail = length - fade + i;
								output[tail] =
									output[tail] * Math.cos(angle) + input[i] * Math.sin(angle);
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
		update(
			play: Play,
			progress: number,
			running: boolean,
			transitioning = false,
			previous?: Play,
		) {
			if (selected !== play.sequenceNumber || progress < last) {
				stop(0.18, true);
				fired.clear();
				// A replay rewinds only the finish. Skip cues before the cut, such as the snap.
				last = selected === play.sequenceNumber ? progress - Number.EPSILON : 0;
				selected = play.sequenceNumber;
			}
			playing = running;
			if (!running || document.hidden) {
				stop();
				last = progress;
				return;
			}
			if (enabled && !bed) {
				sound("crowd", 0.36);
				status.textContent = "";
			}
			if (transitioning) {
				last = progress;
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
			if (!s.event && (!s.kick || s.returning)) {
				cue("defense", 0.012, () => {
					if (crowdResponse(play, previous, home).defense) {
						sound("cheer", 0.16, 0.93, 2.3);
					}
				});
				const seed = Number(play.sequenceNumber) || 0;
				const pitch = 0.86 + (seed % 7) * 0.045;
				if (seed % 2) {
					cue("strain", 0.27, () => sound("grunt", 0.25, pitch, 0.55));
				}
				cue("snap", timing.snap, () => sound("snap", 0.18));
				cue("block", 0.29, () => sound("pad", 0.26));
				if ((s.pass || s.returning) && !s.incomplete) {
					cue("catch", timing.arrival, () => sound("pad", 0.23, 1.16));
				}
				if (timing.contact !== null) {
					cue("tackle", timing.contact, () => {
						sound("hit", 0.45, 0.91);
						sound("grunt", 0.4, 2 - pitch, 0.76);
					});
					if (timing.helper) {
						cue("pile", timing.contact + 0.21 / playDuration(play), () =>
							sound("grunt", 0.26, 0.81, 0.58),
						);
					}
					cue("land", timing.ground, () => sound("ground", 0.39));
				}
				if (!s.incomplete && !s.sack) {
					const stride = 0.29 / playDuration(play);
					const step = Math.floor(
						(progress - (s.pass || s.returning ? timing.arrival : 0.28)) / stride,
					);
					if (step >= 0 && progress < (timing.contact ?? 0.91)) {
						cue(
							"step" + step,
							(s.pass || s.returning ? timing.arrival : 0.28) + step * stride,
							() => sound("step", 0.095, step % 2 ? 1.06 : 0.94),
						);
					}
				}
			}
			if (!s.event) {
				cue("reaction", s.incomplete ? timing.arrival : (timing.contact ?? 0.8), () => {
					const response = crowdResponse(play, previous, home);
					const { reaction } = response;
					sound(
						"clap",
						reaction === "score" ? 0.32 : reaction === "boo" ? 0.08 : 0.17,
						0.94 + (Number(play.sequenceNumber) % 5 || 0) * 0.03,
					);
					if (reaction === "incomplete") {
						sound("aww", response.aww, 0.96);
						sound("cheer", response.cheer, 1.04, 2.1);
					} else if (reaction === "boo") {
						sound("cheer", 0.07, 1.06, 2);
						sound("boo", 0.14, 1, 2.8);
					} else if (reaction === "score") {
						sound("cheer", 0.52, 1, 6);
					} else if (reaction === "roar") {
						sound("cheer", 0.38, 1, 4);
					} else if (reaction === "cheer") {
						sound("cheer", 0.23, 1.04, 3);
					} else {
						sound("cheer", 0.13, 1, 2.2);
					}
				});
			}
			last = progress;
		},
	};
}
