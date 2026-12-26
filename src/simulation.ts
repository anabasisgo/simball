import type { Mesh } from "three";

import { clamp, mix, smooth } from "./math";
import type { Player, PlayerPose } from "./players";
import type { Play, Team, TeamRef } from "./types";

export interface SimulationModels {
	playerGroups: Player[];
	lineOfScrimmage: Mesh;
	gainLine: Mesh;
	ball: Mesh;
	marker: Mesh;
}
const OFFENSE = [
	[-0.6, 0],
	[-0.8, -1.65],
	[-0.8, 1.65],
	[-1, -3.3],
	[-1, 3.3],
	[-4.5, 0],
	[-6, 2.8],
	[-1.5, -18],
	[-1.5, 18],
	[-1.2, -7],
	[-1.2, 10],
];
const DEFENSE = [
	[1, 0],
	[1, -2],
	[1, 2],
	[1.2, -4],
	[1.2, 4],
	[5, -5],
	[5, 5],
	[6, 0],
	[7, -17],
	[7, 17],
	[13, 1],
];
const teamKey = (ref: TeamRef | undefined) => String(ref?.$key ?? ref?.id ?? "");
export function playKind(play: Play) {
	return (play.type?.slug || play.type?.text || "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
}
export function playSituation(p: Play) {
	const slug = playKind(p);
	const start = clamp(100 - Number(p.start?.yardsToEndzone ?? 50), 0, 100);
	const yards = p.end?.yardsToEndzone;
	const end =
		yards != null && Number.isFinite(Number(yards))
			? 100 - Number(yards)
			: start + (Number(p.statYardage) || 0);
	const from = teamKey(p.start?.team);
	const to = teamKey(p.end?.team);
	const turnover = from && to && from !== to;
	return {
		start,
		end: clamp(turnover ? 100 - end : end, 0, 100),
		event: /timeout|period|half|warning|penalty|end-of-game/.test(slug),
		kick: /kickoff|punt|field-goal|extra-point/.test(slug),
		pass: /pass|interception/.test(slug),
		sack: /sack/.test(slug),
		kickoff: /kickoff/.test(slug),
		fieldGoal: /field-goal|extra-point/.test(slug),
		scoring: /touchdown/.test(slug),
		incomplete: /incomplete|incompletion/.test(slug),
	};
}
/** Give long gains time to develop instead of moving every play at the same speed. */
export function playDuration(p: Play) {
	return durationFor(playSituation(p));
}
function durationFor({ kick, start, end }: ReturnType<typeof playSituation>) {
	return kick ? 9 : clamp(3 + Math.abs(end - start) / 6, 5.5, 13);
}
type Point = { x: number; z: number };
function curve(a: Point, b: Point, c: Point, u: number): Point {
	return {
		x: (1 - u) ** 2 * a.x + 2 * (1 - u) * u * b.x + u * u * c.x,
		z: (1 - u) ** 2 * a.z + 2 * (1 - u) * u * b.z + u * u * c.z,
	};
}
export function playTiming(p: Play) {
	const s = playSituation(p);
	const contact = !(
		s.event ||
		s.scoring ||
		s.incomplete ||
		s.kick ||
		/out of bounds|ran ob|kneel|spike/i.test(p.text ?? "")
	);
	const duration = durationFor(s);
	return {
		snap: 0.15,
		release: 0.37,
		arrival: 0.67,
		contact: contact ? 1 - 0.92 / duration : null,
		ground: 1 - 0.34 / duration,
	};
}
export function simulatePlay(p: Play, t: number, models: SimulationModels, away: Team) {
	const { playerGroups, lineOfScrimmage, gainLine, ball, marker } = models;
	const s = playSituation(p);
	const { start, end } = s;
	const timing = playTiming(p);
	const hit = timing.contact ?? 1;
	const fall = timing.contact === null ? 0 : smooth((t - hit) / (timing.ground - hit));
	const duration = durationFor(s);
	const awayOffense = (teamKey(p.start?.team) || teamKey(p.team)) === String(away.id);
	const seed = Number(p.sequenceNumber) || 0;
	const side = seed % 2 ? -1 : 1;
	const carrierIndex = s.sack ? 5 : s.pass ? (side < 0 ? 7 : 8) : 6;
	const tackler = s.pass ? (side < 0 ? 8 : 9) : 7;
	// Occasionally send a second defender sliding across the pile.
	const helper = timing.contact !== null && seed % 3 === 1 ? 6 : -1;
	const carrierZ = s.sack ? 0 : s.pass ? side * (13 + (seed % 5)) : side * (3 + (seed % 4));
	const travel = (time: number) => {
		const u = clamp(
			(time - timing.snap) / ((timing.contact === null ? 0.92 : hit) - timing.snap),
			0,
			1,
		);
		// Short acceleration and braking ramps leave room for a full-speed stride.
		return (u < 0.15 ? (u * u) / 0.3 : u > 0.85 ? 0.85 - (1 - u) ** 2 / 0.3 : u - 0.075) / 0.85;
	};
	const kickYards = Number(p.text?.match(/(?:kicks|punts) (\d+) yards/i)?.[1]) || 45;
	const landing = s.fieldGoal ? 110 : clamp(start + kickYards, 0, 102);
	const carrier = (time: number): Point => {
		if (s.kick) {
			return {
				x: mix(landing, end, smooth((time - 0.67) / 0.22)),
				z: carrierZ,
			};
		}
		return curve(
			{ x: start + OFFENSE[carrierIndex][0], z: OFFENSE[carrierIndex][1] },
			{
				x: s.pass ? mix(start, end, 0.65) : start - 1,
				z: s.pass ? OFFENSE[carrierIndex][1] : carrierZ * 0.25,
			},
			{ x: end, z: carrierZ },
			travel(time),
		);
	};
	function route(i: number, time: number, defending: boolean): Point {
		const u = travel(time);
		const [x, z] = (defending ? DEFENSE : OFFENSE)[i];
		const from = { x: start + x, z };
		if (s.kick && !s.fieldGoal) {
			if (defending) {
				if (i === 7) {
					return carrier(time);
				}
				const spread = (i - 5) * 4.3;
				return {
					x: mix(
						landing - 9 - (i % 3) * 4,
						end - 2 + (i % 3) * 2,
						smooth((time - 0.48) / 0.4),
					),
					z: mix(spread, spread * 0.5 + carrierZ * 0.5, u),
				};
			}
			const spread = (i - 5) * 4.3;
			if (i === 5 && time < 0.37) {
				return {
					x: mix(start - (s.kickoff ? 6 : 12), start, smooth((time - 0.15) / 0.22)),
					z: 0,
				};
			}
			if (i === 5) {
				return { x: mix(start, start + 6, smooth((time - 0.37) / 0.36)), z: 0 };
			}
			const origin = s.kickoff ? start - 0.5 : from.x;
			return {
				x: mix(origin, end + 1.5 + (i % 3), smooth((time - 0.2) / 0.68)),
				z: mix(s.kickoff ? spread : z, carrierZ + spread * 0.3, u),
			};
		}
		if (s.fieldGoal && i === 5 && !defending) {
			return { x: start - 7 + smooth((time - 0.25) / 0.15), z: 0 };
		}
		if (defending) {
			if (i < 5) {
				return {
					x: mix(from.x, start + 0.1, smooth((time - 0.17) / 0.2)),
					z: z + Math.sin(u * 5 + i) * 0.22 * u,
				};
			}
			if (i === tackler && timing.contact !== null) {
				const target = carrier(Math.min(hit, time + 0.09));
				const close = smooth((time - 0.22) / (hit - 0.22));
				const wrap = smooth((time - hit) / (timing.ground - hit));
				return curve(
					from,
					{ x: mix(from.x, end, 0.42), z: mix(z, carrierZ, 0.34) },
					{ x: target.x + 0.63 - wrap * 0.48, z: target.z + side * (0.18 + wrap * 0.47) },
					close,
				);
			}
			const target = carrier(Math.min(1, time + 0.13));
			const pursuit = smooth((time - 0.25 - (i === 7 ? 0 : 0.035)) / 0.62);

			if (i === helper) {
				const dive = smooth(((time - hit) * duration - 0.21) / 0.52);
				return curve(
					from,
					{ x: mix(from.x, target.x, 0.65), z: z * 0.7 + carrierZ * 0.3 },
					{ x: target.x + 1.65 - dive * 2.05, z: target.z - side * (1.35 - dive * 0.68) },
					pursuit,
				);
			}
			const gap = 1.4 + (i % 3) * 1.2;
			return curve(
				from,
				{ x: mix(from.x, target.x, 0.65), z: z * 0.7 + carrierZ * 0.3 },
				{ x: target.x + gap, z: target.z + (i % 2 ? gap : -gap) * 0.5 },
				pursuit,
			);
		}
		if (i === carrierIndex) {
			return carrier(time);
		}
		if (i < 5) {
			return {
				x: mix(from.x, start - 0.9, smooth((time - 0.15) / 0.18)),
				z: z + Math.sin(u * 4 + i) * 0.15 * u,
			};
		}
		if (i === 5) {
			return {
				x: start - 4.5 - (s.pass ? 2.5 : 0.6) * smooth((time - 0.14) / 0.2),
				z: s.pass ? -side * smooth((time - 0.3) / 0.4) : 0,
			};
		}
		if (s.kick) {
			return { x: mix(from.x, end - 3 - (i % 4), u), z: mix(z, z * 0.7, u) };
		}
		const depth = Math.max(7, Math.min(26, end - start + 6 + (i % 3) * 3));
		const cut = i % 2 ? -1 : 1;
		return curve(
			from,
			{ x: start + depth * 0.7, z },
			{ x: start + depth, z: clamp(z + cut * 6, -24, 24) },
			u,
		);
	}
	lineOfScrimmage.position.x = start;
	lineOfScrimmage.visible = !s.event;
	gainLine.position.x = clamp(start + (Number(p.start?.distance) || 10), 0, 100);
	gainLine.visible = !s.event && !!p.start?.down;
	const headingTime = clamp(t, 0.16, Math.min(hit - 0.015, 0.88));
	const stance = 1 - smooth((t - 0.12) / 0.07);
	for (let i = 0; i < 11; i++) {
		for (const defending of [false, true]) {
			const player = playerGroups[i + (defending === awayOffense ? 11 : 0)];
			const point = route(i, t, defending);

			const before = route(i, headingTime - 0.002, defending),
				after = route(i, headingTime + 0.002, defending);
			const actualBefore =
					headingTime === t ? before : route(i, Math.max(0, t - 0.002), defending),
				actualAfter =
					headingTime === t ? after : route(i, Math.min(1, t + 0.002), defending);
			const dx = after.x - before.x,
				dz = after.z - before.z;
			const speed =
				Math.hypot(actualAfter.x - actualBefore.x, actualAfter.z - actualBefore.z) /
				(0.004 * duration);
			player.position.set(point.x, 0, point.z);
			player.visible = !s.event;
			const initial = defending ? -Math.PI / 2 : Math.PI / 2;
			const heading = Math.hypot(dx, dz) > 0.0001 ? Math.atan2(dx, dz) : initial;

			// Blend facing out of the set stance, and retain the route's heading after stopping.

			const angle = Math.atan2(Math.sin(heading - initial), Math.cos(heading - initial));
			player.rotation.y = initial + angle * (1 - stance);
			let distance = 0;
			let prev = route(i, 0, defending);
			for (let step = 1; step <= 16; step++) {
				const next = route(i, (t * step) / 16, defending);
				distance += Math.hypot(next.x - prev.x, next.z - prev.z);
				prev = next;
			}
			let pose: PlayerPose = t < 0.16 ? "stance" : i < 5 && !s.kick ? "block" : "run";
			let amount = i < 5 ? 0.9 : 0.35;
			if (!defending && i === 5 && s.pass && t > 0.28 && t < 0.43) {
				pose = "throw";
				amount = Math.sin(((t - 0.28) / 0.15) * Math.PI);
			}
			if (!defending && i === carrierIndex && t > 0.58 && s.pass && t < 0.7) {
				pose = "catch";
			}
			if (
				!defending &&
				!s.kick &&
				!s.incomplete &&
				i === carrierIndex &&
				t > (s.pass ? timing.arrival : 0.28)
			) {
				pose = "carry";
			}
			if (s.kick && defending && i === 7) {
				pose = t > 0.67 ? "carry" : t > 0.58 ? "catch" : "stance";
			}

			if (
				timing.contact !== null &&
				((!defending && i === carrierIndex) ||
					(defending && (i === tackler || i === helper))) &&
				t >= hit
			) {
				pose = defending ? "wrap" : "tackle";
				amount =
					defending && i === helper ? smooth(((t - hit) * duration - 0.21) / 0.52) : fall;
				amount = Math.round(amount * 8) / 8;
				const aim = defending ? -Math.PI / 2 : Math.PI / 2;
				const turn = aim - player.rotation.y;
				player.rotation.y +=
					Math.atan2(Math.sin(turn), Math.cos(turn)) *
					smooth(((t - hit) * duration) / 0.24);
			}
			player.pose(t, distance, speed, pose, pose === "stance" ? amount * stance : amount);
		}
	}
	const runner = carrier(t);
	const qb = route(5, t, false);
	let bx = runner.x,
		bz = runner.z,
		by = 1.25;
	if (s.kickoff && t < timing.release) {
		bx = start;
		bz = 0;
		by = 0.23;
	} else if (t < timing.snap) {
		bx = start - 0.5;
		bz = 0;
		by = 0.3;
	} else if (!s.kickoff && t < 0.21) {
		const snap = smooth((t - timing.snap) / 0.06);
		bx = mix(start - 0.5, qb.x, snap);
		bz = qb.z * snap;
		by = mix(0.3, s.pass || s.kick ? 1.5 : 1.25, snap);
	} else if (s.pass || s.kick) {
		const flight = clamp((t - timing.release) / (timing.arrival - timing.release), 0, 1);
		const destination = s.fieldGoal ? { x: 110, z: 0 } : carrier(0.67);
		bx = mix(s.kickoff ? start : qb.x, destination.x, flight);
		bz = mix(qb.z, destination.z, flight);
		by =
			(s.kickoff ? mix(0.23, 1.5, flight) : 1.5) +
			Math.sin(Math.PI * flight) *
				(s.kick ? 12 : Math.min(7, Math.abs(end - start) * 0.14 + 2));
		if (t > timing.arrival && s.incomplete) {
			const drop = clamp((t - timing.arrival) * duration, 0, 1);
			bx += drop * 2;
			by =
				drop < 0.52
					? 1.5 - 1.31 * (drop / 0.52) ** 2
					: 0.19 + 0.32 * Math.sin((Math.PI * (drop - 0.52)) / 0.48);
		} else if (t > timing.arrival) {
			bx = s.fieldGoal ? 110 : runner.x;
			bz = s.fieldGoal ? 0 : runner.z;
			by = s.fieldGoal ? 5 : s.incomplete ? 0.2 : 1.25;
		}
	} else if (t < 0.28) {
		const handoff = smooth((t - 0.21) / 0.07);
		bx = mix(qb.x, runner.x, handoff);
		bz = mix(qb.z, runner.z, handoff);
	}
	if (fall > 0) {
		by = mix(by, 0.44, fall);
		bx += fall * 0.32;
	}
	ball.visible = !s.event;
	marker.visible = !s.event && !s.fieldGoal && !(s.incomplete && t > timing.arrival);
	ball.position.set(bx, by, bz + 0.24);
	const flying = t > timing.release && t < timing.arrival;
	ball.rotation.set(
		flying && s.pass ? t * duration * 36 : 0,
		0,
		flying && s.kick ? t * duration * 15 : 0.3,
	);
	marker.position.set(runner.x, 0.08, runner.z);
}
