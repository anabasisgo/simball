import { Vector3 } from "three";

import { clamp, smooth } from "./math";

const turn = (from: number, to: number, amount: number) =>
	from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * amount;

export function createResetPath(
	from: Vector3,
	to: Vector3,
	facing: number,
	targetFacing: number,
	fallen: number,
	index: number,
) {
	const distance = from.distanceTo(to);
	const lateral = new Vector3(-(to.z - from.z), 0, to.x - from.x).normalize();
	const bend = Math.min(0.65, distance * 0.08) * (index % 2 ? 1 : -1);
	const recovery = fallen > 0 ? 0.85 : 0;
	const travelTime = Math.max(0.5, distance / 3.5 + 0.5);
	return {
		from: from.clone(),
		to: to.clone(),
		facing,
		targetFacing,
		fallen,
		distance,
		lateral,
		bend,
		recovery,
		travelTime,
		duration: recovery + 0.25 + travelTime + 0.3,
	};
}

export function sampleResetPath(path: ReturnType<typeof createResetPath>, elapsed: number) {
	const phase = clamp((elapsed - path.recovery - 0.25) / path.travelTime, 0, 1);
	const u = smooth(phase);
	const position = path.from
		.clone()
		.lerp(path.to, u)
		.addScaledVector(path.lateral, Math.sin(Math.PI * u) * path.bend);
	const tangent = path.to
		.clone()
		.sub(path.from)
		.addScaledVector(path.lateral, Math.cos(Math.PI * u) * Math.PI * path.bend);
	const heading = path.distance > 0.02 ? Math.atan2(tangent.x, tangent.z) : path.targetFacing;
	const facing = turn(
		turn(path.facing, heading, smooth((elapsed - path.recovery) / 0.4)),
		path.targetFacing,
		smooth((phase - 0.8) / 0.2),
	);
	return {
		position,
		facing,
		speed: (tangent.length() * 6 * phase * (1 - phase)) / path.travelTime,
		distance: u * path.distance,
		fallen: path.fallen * (1 - smooth(elapsed / Math.max(0.001, path.recovery))),
		settle: smooth((elapsed - path.recovery - 0.25 - path.travelTime) / 0.3),
		done: elapsed >= path.duration,
	};
}
