import { perPlay, playKind, playSituation, playTiming, teamKey } from "./playPlan";
export { playKind, playSituation, playTiming, playDuration } from "./playPlan";
import { type Mesh, Vector3 } from "three";

import { clamp, mix, smooth } from "./math";
import type { Player, PlayerPose } from "./players";
import type { Athlete, Play, Team } from "./types";

const up = new Vector3(0, 1, 0);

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
	[-0.8, -18],
	[-0.8, 18],
	[-2, -7],
	[-2, 10],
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
type Point = { x: number; z: number };
function curve(a: Point, b: Point, c: Point, u: number): Point {
	return {
		x: (1 - u) ** 2 * a.x + 2 * (1 - u) * u * b.x + u * u * c.x,
		z: (1 - u) ** 2 * a.z + 2 * (1 - u) * u * b.z + u * u * c.z,
	};
}
const routesFor = perPlay(stagePlay);
function stagePlay(p: Play) {
	const s = playSituation(p),
		timing = playTiming(p);
	const { start, end, side, z: carrierZ } = s;
	const hit = timing.contact ?? 1;
	const { duration } = timing;
	const short = Number(p.start?.distance) <= 2 || start >= 98;
	const qbDepth = s.shotgun ? -4.5 : -1.8;
	const aborted = s.fumble && !s.pass && !p.participants?.some((a) => a.type === "rusher");
	let carrierIndex = 6;
	if (s.sack || s.kneel || aborted) {
		carrierIndex = 5;
	} else if (s.pass && s.catchX >= start) {
		carrierIndex = side < 0 ? 7 : side > 0 ? 8 : 9;
	}
	const tackler = s.pass && side ? (side < 0 ? 8 : 9) : 7;
	const known = p.participants?.filter((a) => /tackl|assist/.test(a.type)) ?? [];
	const helper = timing.helper ? 6 : -1;
	const hash = s.kick ? 0 : (p.hash ?? 0);
	const role = (pattern: RegExp) => p.participants?.find((a) => pattern.test(a.type))?.athlete;
	const assignments: (Athlete | undefined)[] = [];
	assignments[5] = role(s.kick ? /kicker|punter/ : s.kneel ? /rusher|passer/ : /passer|sacked/);
	if (!s.kick && carrierIndex !== 5) {
		assignments[carrierIndex] = role(
			s.pass ? /^(receiver|target|intended_receiver)$/ : /rusher/,
		);
	}
	if (s.kick || s.interception) {
		assignments[18] = role(/returner|interceptor/);
		assignments[9] = known[0]?.athlete;
	} else {
		assignments[11 + tackler] = known[0]?.athlete;
		if (helper >= 0) {
			assignments[11 + helper] = known[1]?.athlete;
		}
	}
	// A secondary carrier closes on the loose ball or pitch after the first catch.
	const exchange = (s.recovery || s.lateral) && !s.kick && !s.interception;
	const transferAt = s.pass ? timing.arrival + 0.035 : 0.58;
	const recoveredAt = transferAt + 0.1;
	const recipient = role(/recoverer|lateral_receiver/);
	const samePlayer =
		(recipient?.id != null && recipient.id === assignments[carrierIndex]?.id) ||
		/and recovers/i.test(p.text ?? "");
	const recipientIndex = s.turnover ? 7 : samePlayer ? carrierIndex : 10;
	if (exchange && recipient) {
		assignments[recipientIndex + (s.turnover ? 11 : 0)] = recipient;
	}
	if (s.pressure) {
		assignments[15] = role(/pressure|hurry/);
	}
	const assigned = new Set<string>();
	assignments.forEach((a, i) => {
		if (a?.id == null) {
			return;
		}
		const id = String(a.id);
		if (assigned.has(id)) {
			assignments[i] = undefined;
		}
		assigned.add(id);
	});
	p.starters?.forEach((a, i) => {
		if (!assigned.has(String(a.id))) {
			assignments[11 + i] ??= a;
		}
	});
	const formation = OFFENSE.slice();
	formation[5] = [qbDepth, 0];
	formation[6] = s.shotgun ? [-5, 2.6] : [short ? -4 : -6, 0];
	if (s.eligible || short) {
		formation[10] = [-1, 5];
	}
	const travel = (time: number) => {
		const u = clamp(
			(time - timing.snap) / ((timing.contact === null ? 0.92 : hit) - timing.snap),
			0,
			1,
		);
		// Short acceleration and braking ramps leave room for a full-speed stride.
		return (u < 0.15 ? (u * u) / 0.3 : u > 0.85 ? 0.85 - (1 - u) ** 2 / 0.3 : u - 0.075) / 0.85;
	};
	const landing = s.catchX;
	const carrier = (time: number): Point => {
		const [x, z] = formation[carrierIndex];
		const from = { x: start + x, z };
		if (s.kick || s.pass) {
			if (time < timing.arrival && !s.kick) {
				const u = clamp((time - timing.snap) / (timing.arrival - timing.snap), 0, 1);
				return curve(
					from,
					{ x: mix(from.x, landing, 0.6), z: mix(z, carrierZ, 0.22) },
					{ x: landing, z: carrierZ },
					u,
				);
			}
			return {
				x: mix(
					landing,
					s.incomplete ? landing : end,
					clamp(
						(time - timing.arrival) / ((timing.contact ?? 0.94) - timing.arrival),
						0,
						1,
					),
				),
				z: carrierZ,
			};
		}
		const progress = travel(time);
		// Cut into the gap before crossing the line even on a long breakaway.
		const runnerX = mix(from.x, end, progress);
		const cut = end > start ? clamp((runnerX - from.x) / (start - from.x), 0, 1) : progress;
		return { x: runnerX, z: mix(from.z, carrierZ, smooth(cut)) };
	};
	function route(i: number, time: number, defending: boolean): Point {
		const u = travel(time);
		const [x, z] = defending ? DEFENSE[i] : formation[i];
		const from = { x: start + x, z };
		// Move each blocking pair together, leaving space on the runner's shoulder.
		if (i < 5 && !s.pass && !s.kick && !s.sack && !s.kneel) {
			const offset = OFFENSE[i][1] - carrierZ;
			const push = (offset >= 0 ? 1 : -1) * Math.max(0, 1.4 - Math.abs(offset) * 0.4);
			const engage = smooth((time - timing.snap) / 0.17);
			return {
				x: mix(from.x, start + (defending ? 0.7 : -0.35), engage),
				z: mix(z, OFFENSE[i][1] + push, engage),
			};
		}
		if (exchange && i === recipientIndex && defending === !!s.turnover) {
			if (samePlayer) {
				return carrier(time);
			}
			const reach = clamp((time - timing.snap) / (recoveredAt - timing.snap), 0, 1);
			const target = carrier(recoveredAt);
			return time >= recoveredAt
				? carrier(time)
				: { x: mix(from.x, target.x, reach), z: mix(from.z, target.z, reach) };
		}
		if (exchange && !defending && i === carrierIndex && time > transferAt) {
			return carrier(transferAt);
		}
		if (s.returning && !defending && i === 9 && timing.contact !== null) {
			const u = clamp((time - timing.snap) / (hit - timing.snap), 0, 1);
			return {
				x: mix(s.kickoff ? start - 0.5 : from.x, end - 0.5, u),
				z: mix(s.kickoff ? 17 : z, carrierZ + 0.35, u),
			};
		}
		if (s.kick && !s.fieldGoal) {
			if (defending) {
				if (i === 7) {
					if (s.touchback) {
						return { x: landing - 6, z: carrierZ + 5 };
					}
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
		if (s.interception && defending && i === 7) {
			const u = clamp((time - timing.snap) / (timing.arrival - timing.snap), 0, 1);
			return time >= timing.arrival
				? carrier(time)
				: { x: mix(from.x, landing, u), z: mix(z, carrierZ, u) };
		}
		if (defending) {
			if (i === 4 && (s.pressure || s.sack)) {
				const rush = smooth(
					(time - timing.snap) / ((s.sack ? hit : timing.release + 0.12) - timing.snap),
				);
				return { x: mix(from.x, s.sack ? end : start - 6, rush), z: mix(z, 1.25, rush) };
			}
			if (i < 5) {
				return {
					x: mix(from.x, start + 0.1, smooth((time - 0.17) / 0.2)),
					z: z + Math.sin(u * 5 + i) * 0.22 * u,
				};
			}
			if (i === tackler && !s.returning && timing.contact !== null) {
				const target = carrier(Math.min(hit, time + 0.09));
				const close = smooth((time - timing.release) / (hit - timing.release));
				const wrap = smooth((time - hit) / (timing.ground - hit));
				return curve(
					from,
					{ x: mix(from.x, end, 0.42), z: mix(z, carrierZ, 0.34) },
					{ x: target.x + 0.63 - wrap * 0.48, z: target.z + side * (0.18 + wrap * 0.47) },
					close,
				);
			}
			const target = carrier(Math.min(1, time + 0.13));
			const pursuit = smooth(
				(time - (s.pass ? timing.release : 0.25) - (i === 7 ? 0 : 0.035)) / 0.62,
			);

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
			return s.interception ? carrier(Math.min(time, timing.arrival)) : carrier(time);
		}
		if (i < 5) {
			return {
				x: mix(from.x, start - 0.9, smooth((time - 0.15) / 0.18)),
				z: z + Math.sin(u * 4 + i) * 0.15 * u,
			};
		}
		if (i === 5) {
			return {
				x: start + qbDepth - (s.pass ? 7 + qbDepth : 0.6) * smooth((time - 0.14) / 0.2),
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
	const transfer = { exchange, transferAt, recoveredAt, recipientIndex };
	return { route, carrier, carrierIndex, tackler, helper, hash, assignments, transfer };
}
export function simulatePlay(p: Play, t: number, models: SimulationModels, away: Team) {
	const { playerGroups, lineOfScrimmage, gainLine, ball, marker } = models;
	const s = playSituation(p);
	const { start } = s;
	const timing = playTiming(p);
	const hit = timing.contact ?? 1;
	const fall = timing.contact === null ? 0 : smooth((t - hit) / (timing.ground - hit));
	const { duration } = timing;
	const startTeam = teamKey(p.start?.team);
	const awayOffense = startTeam
		? startTeam === String(away.id)
		: s.kickoff && p.end?.team
			? teamKey(p.end.team) !== String(away.id)
			: teamKey(p.team) === String(away.id);
	const { route, carrier, carrierIndex, tackler, helper, hash, assignments, transfer } =
		routesFor(p);
	const { exchange, transferAt, recoveredAt, recipientIndex } = transfer;
	// Routes run toward x=100. Rotate the whole play when attacking the other end.
	const awayRight = (p.period?.number ?? 1) % 2 === 1;
	const direction = awayOffense === awayRight ? 1 : -1;
	const fieldX = (x: number) => (direction === 1 ? x : 100 - x);
	lineOfScrimmage.position.x = fieldX(start);
	lineOfScrimmage.visible = !s.event;
	gainLine.position.x = fieldX(clamp(start + (Number(p.start?.distance) || 10), 0, 100));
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
			const identity = assignments[i + (defending ? 11 : 0)];
			player.identify(identity?.jersey, identity?.displayName ?? identity?.shortName);
			player.position.set(fieldX(point.x), 0, direction * clamp(point.z + hash, -26, 26));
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
			if (
				!defending &&
				i === carrierIndex &&
				t > timing.arrival - 0.09 &&
				s.pass &&
				t < timing.arrival
			) {
				pose = "catch";
			}
			if (
				!defending &&
				!s.kick &&
				!s.incomplete &&
				!s.interception &&
				i === carrierIndex &&
				t > (s.pass ? timing.arrival : 0.28)
			) {
				pose = "carry";
			}
			if (s.returning && defending && i === 7) {
				pose =
					t > timing.arrival && !s.touchback
						? "carry"
						: t > timing.arrival - 0.09
							? "catch"
							: "stance";
			}

			if (exchange && t > transferAt) {
				if (!defending && i === carrierIndex) {
					pose = "run";
				}
				if (defending === !!s.turnover && i === recipientIndex) {
					pose = t < recoveredAt ? "catch" : "carry";
				}
			}
			if (
				timing.contact !== null &&
				(s.returning
					? defending
						? i === 7
						: i === 9
					: (!defending && i === carrierIndex) ||
						(defending && (i === tackler || i === helper))) &&
				t >= hit
			) {
				pose = defending !== s.returning ? "wrap" : "tackle";
				amount =
					defending && i === helper ? smooth(((t - hit) * duration - 0.21) / 0.52) : fall;
				amount = Math.round(amount * 8) / 8;
				const aim = defending ? -Math.PI / 2 : Math.PI / 2;
				const turn = aim - player.rotation.y;
				player.rotation.y +=
					Math.atan2(Math.sin(turn), Math.cos(turn)) *
					smooth(((t - hit) * duration) / 0.24);
			}
			if (direction === -1) {
				player.rotation.y += Math.PI;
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
		const origin = route(5, Math.min(t, timing.release), false);
		const destination = carrier(timing.arrival);
		bx = mix(s.kickoff ? start : origin.x, destination.x, flight);
		bz = mix(origin.z, destination.z, flight);
		const height = s.blocked ? 0.2 : s.fieldGoal ? 5 : 1.5;
		const arc = s.blocked
			? 1
			: s.kick
				? 12
				: Math.min(7, Math.abs(s.catchX - start) * 0.14 + 2);
		by = mix(s.kickoff ? 0.23 : 1.5, height, flight) + Math.sin(Math.PI * flight) * arc;
		if (t > timing.arrival && s.incomplete) {
			const drop = clamp((t - timing.arrival) * duration, 0, 1);
			bx += drop * 2;
			by =
				drop < 0.52
					? 1.5 - 1.31 * (drop / 0.52) ** 2
					: 0.19 + 0.32 * Math.sin((Math.PI * (drop - 0.52)) / 0.48);
		} else if (t > timing.arrival && !s.fieldGoal) {
			bx = runner.x;
			bz = runner.z;
			by = s.touchback ? mix(1.5, 0.2, smooth((t - timing.arrival) * 25)) : 1.25;
		}
	} else if (t < 0.28) {
		const handoff = smooth((t - 0.21) / 0.07);
		bx = mix(qb.x, runner.x, handoff);
		bz = mix(qb.z, runner.z, handoff);
	}
	if (fall > 0) {
		by = mix(by, 0.44, fall);
	}
	const loose = (s.fumble || s.lateral) && t > transferAt && (!exchange || t < recoveredAt);
	if (loose) {
		const u = clamp((t - transferAt) / (recoveredAt - transferAt), 0, 1);
		const release = carrier(transferAt),
			receive = exchange ? carrier(recoveredAt) : release;
		bx = mix(release.x, receive.x, u);
		bz = mix(release.z, receive.z, u);
		by = exchange
			? by + Math.sin(Math.PI * u) * (s.fumble ? -1.05 : 0.5)
			: mix(by, 0.2, smooth(u));
	}
	const placing =
		s.official !== s.end &&
		(s.touchback || s.penalty === "accepted" || (s.event && playKind(p) === "penalty"));
	const dead = s.event ? 0 : s.touchback ? timing.arrival : timing.ground;
	const placement = placing ? smooth((t - dead) / (1 - dead)) : 0;
	if (s.event) {
		bx = start;
		bz = 0;
		by = 0.25;
	}
	if (placing) {
		bx = mix(bx, s.official, placement);
		by = mix(by, 0.24, placement);
		bz *= 1 - placement;
	}
	ball.visible = !s.event || placing;
	marker.visible =
		!s.event &&
		!placement &&
		!loose &&
		!s.touchback &&
		!s.fieldGoal &&
		!(s.incomplete && t > timing.arrival);
	bz = clamp(bz + hash, -26, 26);
	ball.position.set(fieldX(bx), by, direction * (bz + 0.24));
	const flying = t > timing.release && t < timing.arrival;
	ball.rotation.set(
		flying && s.pass ? t * duration * 36 : 0,
		0,
		flying && s.kick ? t * duration * 15 : 0.3,
	);
	if (direction === -1) {
		ball.rotateOnWorldAxis(up, Math.PI);
	}
	marker.position.set(fieldX(bx), 0.08, direction * bz);
	return direction;
}
