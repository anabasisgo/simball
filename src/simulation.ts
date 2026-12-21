import type { Mesh } from "three";

import type { Player } from "./field-models";
import { clamp, mix, smooth } from "./math";
import type { Play, Team, TeamRef } from "./types";

export interface SimulationModels {
	playerGroups: Player[];
	lineOfScrimmage: Mesh;
	gainLine: Mesh;
	ball: Mesh;
	marker: Mesh;
}

const OFFENSE_OFFSETS = [
	[-1, 0],
	[-1, -2.1],
	[-1, 2.1],
	[-1, -4.2],
	[-1, 4.2],
	[-4, 0],
	[-6, 2.5],
	[-2, -12],
	[-2, 12],
	[-2, -8],
	[-2, 8],
];
const DEFENSE_OFFSETS = [
	[2, 0],
	[2, -2.4],
	[2, 2.4],
	[2, -4.8],
	[2, 4.8],
	[6, -7],
	[6, 7],
	[8, 0],
	[10, -12],
	[10, 12],
	[12, 3],
];

function teamKey(ref: TeamRef | undefined) {
	return String(ref?.$key ?? ref?.id ?? "");
}
export function simulatePlay(p: Play, t: number, models: SimulationModels, away: Team) {
	const { playerGroups, lineOfScrimmage, gainLine, ball, marker } = models;
	const slug = p.type?.slug || "";
	const isEvent = /timeout|period|half|warning|penalty|end-of-game/.test(slug);
	const isKick = /kickoff|punt|field-goal/.test(slug);
	const isPass = /pass/.test(slug);
	const isTurnover = /interception|fumble/.test(slug);
	const start = clamp(
		100 - (p.start?.yardsToEndzone == null ? 50 : Number(p.start.yardsToEndzone)),
		0,
		100,
	);
	let end = Number.isFinite(Number(p.end?.yardsToEndzone))
		? 100 - Number(p.end?.yardsToEndzone)
		: start + (Number(p.statYardage) || 0);
	if (
		teamKey(p.end?.team) &&
		teamKey(p.start?.team) &&
		teamKey(p.end?.team) !== teamKey(p.start?.team)
	)
		end = 100 - end;
	end = clamp(end, 0, 100);
	const progress = smooth((t - 0.13) / 0.73);
	const motion = Math.sin(Math.PI * progress);
	const flow = (i: number, scale = 1) =>
		Math.sin(progress * Math.PI * 2 + i * 1.7) * motion * scale;
	const offenseId = teamKey(p.start?.team) || teamKey(p.team);
	const awayOffense = offenseId === String(away.id);
	const offense = awayOffense ? playerGroups.slice(0, 11) : playerGroups.slice(11);
	const defense = awayOffense ? playerGroups.slice(11) : playerGroups.slice(0, 11);
	lineOfScrimmage.position.x = start;
	lineOfScrimmage.visible = !isEvent;
	gainLine.position.x = clamp(start + (Number(p.start?.distance) || 10), 0, 100);
	gainLine.visible = !isEvent && !!p.start?.down;
	const carrierIndex = isKick ? 6 : isPass ? 7 : 6;
	const carrierZ = isPass ? -12 : 2.5;
	let bx = mix(start - 5, end, progress),
		bz = mix(0, carrierZ, progress);
	if (isPass || isKick) {
		const flight = smooth((t - 0.27) / 0.42);
		bx = mix(start - 4, end, flight);
		bz = mix(0, carrierZ, flight);
	}
	for (let i = 0; i < 11; i++) {
		const o = offense[i],
			d = defense[i];
		const [ox, oz] = OFFENSE_OFFSETS[i],
			[dx, dz] = DEFENSE_OFFSETS[i];
		let targetX =
			start + ox + (i < 5 ? 2 : i === 5 ? -2 : Math.min(14, Math.max(4, end - start)) * 0.75);
		let targetZ = oz + (i % 2 ? 2 : -2);
		if (i === carrierIndex) {
			targetX = end;
			targetZ = carrierZ;
		}
		const op = smooth(clamp(progress * (0.88 + (i % 4) * 0.06), 0, 1));
		const dp = smooth(clamp(progress * (0.78 + (i % 5) * 0.075), 0, 1));
		o.position.set(
			mix(start + ox, targetX, op) + flow(i, 0.65),
			0,
			mix(oz, targetZ, op) + flow(i + 3, 1.1),
		);
		d.position.set(
			mix(start + dx, i < 5 ? start + 1 : mix(start + dx, end, 0.7), dp) + flow(i + 5, 0.5),
			0,
			mix(dz, i < 5 ? dz : mix(dz, carrierZ, 0.55), dp) + flow(i + 9, 0.8),
		);
		for (const player of [o, d]) {
			player.visible = !isEvent;
			player.rotation.y = player === o ? Math.PI / 2 : -Math.PI / 2;
			for (const [n, leg] of player.legs.entries())
				leg.rotation.x = isEvent
					? 0
					: Math.sin(t * 30 + i + n * Math.PI) * 0.35 * Math.sin(progress * Math.PI);
		}
	}
	ball.visible = !isEvent;
	marker.visible = !isEvent;
	ball.position.set(
		bx,
		isPass || isKick
			? 1 +
					Math.sin(Math.PI * clamp((t - 0.27) / 0.42, 0, 1)) *
						Math.min(9, Math.abs(end - start) / 3 + 2)
			: 1.5,
		bz,
	);
	marker.position.set(isTurnover ? end : mix(start - 6, end, progress), 0.1, carrierZ);
}
