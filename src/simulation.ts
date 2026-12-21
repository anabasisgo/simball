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
export function playSituation(p: Play) {
	const slug = p.type?.slug || "";
	const start = clamp(
		100 - (p.start?.yardsToEndzone == null ? 50 : Number(p.start.yardsToEndzone)),
		0,
		100,
	);
	let end =
		p.end?.yardsToEndzone != null && Number.isFinite(Number(p.end.yardsToEndzone))
			? 100 - Number(p.end.yardsToEndzone)
			: start + (Number(p.statYardage) || 0);
	if (
		teamKey(p.end?.team) &&
		teamKey(p.start?.team) &&
		teamKey(p.end?.team) !== teamKey(p.start?.team)
	)
		end = 100 - end;
	return {
		start,
		end: clamp(end, 0, 100),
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
	const s = playSituation(p);
	return s.kick ? 9 : Math.max(5.5, Math.min(13, 3 + Math.abs(s.end - s.start) / 6));
}
type Point = { x: number; z: number };
function curve(a: Point, b: Point, c: Point, u: number): Point {
	return {
		x: (1 - u) ** 2 * a.x + 2 * (1 - u) * u * b.x + u * u * c.x,
		z: (1 - u) ** 2 * a.z + 2 * (1 - u) * u * b.z + u * u * c.z,
	};
}
export function simulatePlay(p: Play, t: number, models: SimulationModels, away: Team) {
	const { playerGroups, lineOfScrimmage, gainLine, ball, marker } = models;
	const s = playSituation(p);
	const { start, end } = s;
	const duration = playDuration(p);
	const awayOffense = (teamKey(p.start?.team) || teamKey(p.team)) === String(away.id);
	const offense = awayOffense ? playerGroups.slice(0, 11) : playerGroups.slice(11);
	const defense = awayOffense ? playerGroups.slice(11) : playerGroups.slice(0, 11);
	const seed = Number(p.sequenceNumber) || 0;
	const side = seed % 2 ? -1 : 1;
	const carrierIndex = s.sack ? 5 : s.pass ? (side < 0 ? 7 : 8) : 6;
	const carrierZ = s.sack ? 0 : s.pass ? side * (13 + (seed % 5)) : side * (3 + (seed % 4));
	const travel = (time: number) => smooth((time - 0.15) / 0.72);
	const kickYards = Number(p.text?.match(/(?:kicks|punts) (\d+) yards/i)?.[1]) || 45;
	const landing = s.fieldGoal ? 110 : clamp(start + kickYards, 0, 102);
	const carrier = (time: number): Point => {
		if (s.kick)
			return {
				x: mix(landing, end, smooth((time - 0.67) / 0.22)),
				z: carrierZ,
			};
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
				if (i === 7) return carrier(time);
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
			if (i === 5 && time < 0.37)
				return {
					x: mix(start - (s.kickoff ? 6 : 12), start, smooth((time - 0.15) / 0.22)),
					z: 0,
				};
			const origin = s.kickoff ? start - 0.5 : from.x;
			return {
				x: mix(origin, end + 1.5 + (i % 3), smooth((time - 0.2) / 0.68)),
				z: mix(s.kickoff ? spread : z, carrierZ + spread * 0.3, u),
			};
		}
		if (s.fieldGoal && i === 5 && !defending)
			return { x: start - 7 + smooth((time - 0.25) / 0.15), z: 0 };
		if (defending) {
			if (i < 5)
				return {
					x: mix(from.x, start + 0.1, smooth((time - 0.17) / 0.2)),
					z: z + Math.sin(u * 5 + i) * 0.22 * u,
				};
			const target = carrier(Math.min(1, time + 0.13));
			const pursuit = smooth((time - 0.25 - (i === 7 ? 0 : 0.035)) / 0.62);
			const tackler = s.pass ? (side < 0 ? 8 : 9) : 7;
			const gap = i === tackler ? 0.25 : 1.4 + (i % 3) * 1.2;
			return curve(
				from,
				{ x: mix(from.x, target.x, 0.65), z: z * 0.7 + carrierZ * 0.3 },
				{ x: target.x + gap, z: target.z + (i % 2 ? gap : -gap) * 0.5 },
				pursuit,
			);
		}
		if (i === carrierIndex) return carrier(time);
		if (i < 5)
			return {
				x: mix(from.x, start - 0.9, smooth((time - 0.15) / 0.18)),
				z: z + Math.sin(u * 4 + i) * 0.15 * u,
			};
		if (i === 5)
			return {
				x: start - 4.5 - (s.pass ? 2.5 : 0.6) * smooth((time - 0.14) / 0.2),
				z: s.pass ? -side * smooth((time - 0.3) / 0.4) : 0,
			};
		if (s.kick) return { x: mix(from.x, end - 3 - (i % 4), u), z: mix(z, z * 0.7, u) };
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
	for (let i = 0; i < 11; i++)
		for (const defending of [false, true]) {
			const player = (defending ? defense : offense)[i];
			const point = route(i, t, defending);
			const headingTime = clamp(t, 0.16, 0.84);
			const before = route(i, headingTime - 0.002, defending),
				after = route(i, headingTime + 0.002, defending);
			const actualBefore = route(i, Math.max(0, t - 0.002), defending),
				actualAfter = route(i, Math.min(1, t + 0.002), defending);
			const dx = after.x - before.x,
				dz = after.z - before.z;
			const speed =
				Math.hypot(actualAfter.x - actualBefore.x, actualAfter.z - actualBefore.z) /
				(0.004 * duration);
			player.position.set(point.x, 0, point.z);
			player.visible = !s.event;
			const heading =
				Math.hypot(dx, dz) > 0.0001
					? Math.atan2(dx, dz)
					: defending
						? -Math.PI / 2
						: Math.PI / 2;
			const stance = 1 - smooth((t - 0.12) / 0.07);
			// Blend facing out of the set stance, and retain the route's heading after stopping.
			const initial = defending ? -Math.PI / 2 : Math.PI / 2;
			const angle = Math.atan2(Math.sin(heading - initial), Math.cos(heading - initial));
			player.rotation.y = initial + angle * (1 - stance);
			let distance = 0;
			let prev = route(i, 0, defending);
			for (let step = 1; step <= 16; step++) {
				const next = route(i, (t * step) / 16, defending);
				distance += Math.hypot(next.x - prev.x, next.z - prev.z);
				prev = next;
			}
			let pose: PlayerPose =
				t < 0.16 ? "stance" : i < 5 && !s.kickoff && !s.kick ? "block" : "run";
			let amount = i < 5 ? 0.9 : 0.35;
			if (!defending && i === 5 && s.pass && t > 0.28 && t < 0.43) {
				pose = "throw";
				amount = Math.sin(((t - 0.28) / 0.15) * Math.PI);
			}
			if (!defending && i === carrierIndex && t > 0.58 && s.pass && t < 0.7) pose = "catch";
			if (!defending && !s.kick && i === carrierIndex && (!s.pass || t > 0.7)) pose = "carry";
			if (s.kick && defending && i === 7)
				pose = t > 0.67 ? "carry" : t > 0.58 ? "catch" : "stance";
			const tackler = s.pass ? (side < 0 ? 8 : 9) : 7;
			if (
				!s.kick &&
				!s.scoring &&
				!s.incomplete &&
				((!defending && i === carrierIndex) || (defending && i === tackler)) &&
				t > 0.83
			) {
				pose = "tackle";
				amount = smooth((t - 0.83) / 0.1);
			}
			player.pose(t, distance, speed, pose, pose === "stance" ? amount * stance : amount);
		}
	const runner = carrier(t);
	const qb = route(5, t, false);
	let bx = runner.x,
		bz = runner.z,
		by = 1.25;
	if (t < 0.15) {
		bx = start - 0.5;
		bz = 0;
		by = 0.3;
	} else if (s.pass || s.kick) {
		const flight = clamp((t - 0.37) / 0.3, 0, 1);
		const destination = s.fieldGoal ? { x: 110, z: 0 } : carrier(0.67);
		bx = mix(s.kickoff ? start : qb.x, destination.x, flight);
		bz = mix(qb.z, destination.z, flight);
		by =
			1.5 +
			Math.sin(Math.PI * flight) *
				(s.kick ? 12 : Math.min(7, Math.abs(end - start) * 0.14 + 2));
		if (t > 0.67) {
			bx = s.fieldGoal ? 110 : runner.x;
			bz = s.fieldGoal ? 0 : runner.z;
			by = s.fieldGoal ? 5 : s.incomplete ? 0.2 : 1.25;
		}
	} else if (t < 0.28) {
		const handoff = smooth((t - 0.15) / 0.13);
		bx = mix(qb.x, runner.x, handoff);
		bz = mix(qb.z, runner.z, handoff);
	}
	if (!s.incomplete && !s.kick && !s.scoring && t > 0.83)
		by = mix(by, 0.45, smooth((t - 0.83) / 0.1));
	ball.visible = !s.event;
	marker.visible = !s.event && !s.fieldGoal;
	ball.position.set(bx, by, bz + 0.24);
	ball.rotation.set(0, 0, t > 0.37 && t < 0.67 ? t * 85 : 0.3);
	marker.position.set(runner.x, 0.08, runner.z);
}
