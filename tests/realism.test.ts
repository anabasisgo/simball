import assert from "node:assert/strict";
import { test } from "node:test";

import { Group } from "three";

import { normalizeGame } from "../src/data";
import { createFeed, replayPlay, refId } from "../src/feed";
import { loadRoster, preparePlays } from "../src/lineup";
import { playSituation, playTiming, simulatePlay, type SimulationModels } from "../src/simulation";
import type { Play } from "../src/types";

const away = { id: "14", abbreviation: "LA" },
	home = { id: "26", abbreviation: "SEA" };
function fixture(id: number, start: number, slug: string, text: string, statYardage: number): Play {
	return {
		id: "401873143" + id,
		sequenceNumber: id * 100,
		start: { team: away, yardsToEndzone: 100 - start },
		type: { slug },
		text,
		statYardage,
	};
}
function frame(play: Play, t: number) {
	const ball = new Group(),
		marker = new Group(),
		lineOfScrimmage = new Group(),
		gainLine = new Group();
	const playerGroups = Array.from({ length: 22 }, () =>
		Object.assign(new Group(), { pose() {}, identify() {} }),
	);
	simulatePlay(
		play,
		t,
		{
			playerGroups,
			ball,
			marker,
			lineOfScrimmage,
			gainLine,
		} as unknown as SimulationModels,
		away,
	);
	return { ball, marker, playerGroups, lineOfScrimmage, gainLine };
}
test("reported catches stay synchronized with the runner, including signed YAC", () => {
	for (const [id, start, gain, yac, x] of [
		[86, 34, 4, 10, 28],
		[182, 47, 5, 7, 45],
		[231, 57, 16, 0, 73],
		[442, 22, 7, 4, 25],
		[1, 22, 7, -2, 31],
	]) {
		const raw = fixture(
			id,
			start,
			"pass-reception",
			id === 86 ? "pass short left" : id === 231 ? "pass deep middle" : "pass short right",
			gain,
		);
		const p = replayPlay({ ...raw, afterCatchYardage: yac });
		assert.deepEqual(p, replayPlay({ ...raw, yardsAfterCatch: yac }));
		const timing = playTiming(p);
		const { ball, playerGroups } = frame(p, timing.arrival);
		assert.equal(ball.position.x, x);
		assert.ok(
			playerGroups
				.slice(0, 11)
				.some((a) => a.position.x === x && Math.abs(a.position.z - ball.position.z) < 0.3),
		);
		assert.equal(frame(p, timing.contact!).ball.position.x, start + gain);
		assert.deepEqual(frame(p, timing.arrival).ball.position, ball.position);
	}
});
test("touchback and return use the kicking team's coordinates", () => {
	for (const [id, yards, text, spot] of [
		[41, 64, "to LA 1. R.Rivers to LA 29 for 28 yards", 71],
		[396, 65, "Touchback to the SEA 20", 80],
	] as const) {
		const p = {
			...fixture(id, 35, "kickoff", `kicks ${yards} yards ${text}`, id === 41 ? 28 : 0),
			team: home,
			end: { team: home, yardsToEndzone: spot },
		};
		assert.equal(frame(p, playTiming(p).arrival).ball.position.x, 35 + yards);
		assert.equal(frame(p, 1).ball.position.x, spot);
		assert.equal(playTiming(p).contact === null, id === 396);
	}
});
test("enforce only after the tackle, suppress a nullified punt and leave misses loose", () => {
	const p = {
		...fixture(
			278,
			74,
			"rush",
			"(Shotgun) up the middle (D.Hall; L.Williams). PENALTY on SEA",
			4,
		),
		end: { yardsToEndzone: 11 },
	};
	assert.equal(frame(p, playTiming(p).ground).ball.position.x, 78);
	assert.equal(frame(p, 1).ball.position.x, 89);
	const flag = {
		...fixture(136, 38, "penalty", "(Punt formation) PENALTY - No Play.", 5),
		end: { yardsToEndzone: 57 },
	};
	assert.equal(playSituation(flag).kick, false);
	assert.equal(frame(flag, 1).ball.position.x, 43);
	const miss = fixture(
		111,
		38,
		"pass-incompletion",
		"reported in as eligible. pass incomplete short left",
		0,
	);
	assert.equal(playTiming(miss).contact, null);
	assert.ok(frame(miss, 1).ball.position.y < 0.25);
	assert.equal(frame(miss, 1).marker.visible, false);
});
test("team scoped tacklers exclude injury notes and follow the reported gap", () => {
	const rush = fixture(
		160,
		43,
		"rush",
		"right guard (M.Morris; E.Jones). SEA-E.Forbes was injured",
		4,
	);
	const roster = ["M. Morris", "E. Jones", "E. Forbes"].map((shortName, id) => ({
		id,
		shortName,
		team: home,
	}));
	const [p, next] = preparePlays(
		[rush, fixture(420, 20, "rush", "up the middle", 2)],
		[away, home],
		roster,
	);
	assert.deepEqual(
		p.participants.map((a) => a.athlete?.id),
		[0, 1],
	);
	assert.equal(next.hash, 1.7);
	assert.equal(playSituation(next).z, 0);
});
test("same-clock summary records retain corrected IDs across drives", () => {
	const plays = [358, 389, 396, 420].map((id) => ({
		...fixture(id, 99, id === 358 ? "rushing-touchdown" : "rush", "", 1),
		clock: { displayValue: "8:02" },
	}));
	const game = normalizeGame({
		drives: { previous: [{ plays }], current: { plays: [{ ...plays[0], awayScore: 7 }] } },
		plays,
	});
	assert.equal(game.plays?.length, 4);
	assert.equal(game.plays?.[0].awayScore, 7);
	assert.equal(game.plays?.filter((p) => playSituation(p).scoring).length, 1);
});
test("late athlete joins and participant removals invalidate only affected records", () => {
	const feed = createFeed();
	const p = {
		...fixture(420, 20, "rush", "up the middle", 2),
		participants: [{ type: "tackler", athlete: { $key: "1" } }],
	};
	const topic = "game";
	feed.push({
		topic,
		type: "checkpoint",
		messageId: 1,
		data: { entities: { plays: { p }, athletes: {} } },
	});
	const join = feed.push({
		topic,
		type: "update",
		messageId: 2,
		data: [{ op: "add", path: "/entities/athletes/1", value: { jersey: "9" } }],
	});
	assert.equal(join?.plays[0].participants?.[0].athlete?.jersey, "9");
	const correction = feed.push({
		topic,
		type: "update",
		messageId: 3,
		data: [{ op: "remove", path: "/entities/plays/p/participants/0" }],
	});
	assert.equal(correction?.plays.length, 1);
	assert.equal(correction?.plays[0].participants, undefined);
});
test("Core refs are parsed locally and missing rosters are optional", async (t) => {
	const link =
		"http://sports.core.api.espn.com/v2/sports/football/leagues/nfl/seasons/2026/athletes/12483?lang=en";
	assert.equal(refId({ $ref: link }), "12483");
	assert.equal(refId({ $ref: link.replace("espn.com", "example.org") }), undefined);
	t.mock.method(globalThis, "fetch", async () => {
		throw Error("offline");
	});
	assert.deepEqual(await loadRoster("401873143", home), []);
});

test("a pick in the end zone turns back toward the receiving team's seven", () => {
	const p = {
		...fixture(
			2,
			72,
			"pass-interception-return",
			"pass deep right INTERCEPTED by C.Smith at SEA -7. C.Smith to SEA 7 for 14 yards",
			14,
		),
		end: { team: home, yardsToEndzone: 93 },
	};
	const timing = playTiming(p);
	for (const [time, x] of [
		[timing.arrival, 107],
		[timing.contact!, 93],
	]) {
		const { ball, playerGroups } = frame(p, time);
		assert.equal(ball.position.x, x);
		assert.equal(playerGroups[18].position.x, x);
	}
});
test("a loose ball loses its marker until the defense recovers", () => {
	const p = {
		...fixture(3, 40, "fumble-recovery-opponent", "FUMBLES, recovered by SEA", 2),
		end: { team: home, yardsToEndzone: 42 },
		participants: [
			{ type: "rusher", athlete: { id: 2 } },
			{ type: "recoverer", athlete: { id: 3 } },
		],
	};
	assert.equal(frame(p, 0.63).marker.visible, false);
	const { ball, playerGroups, marker } = frame(p, 1);
	assert.equal(marker.visible, true);
	assert.equal(ball.position.x, 42);
	assert.equal(playerGroups[18].position.x, 42);
});
test("left runs go to the offense’s left in either direction", () => {
	for (const team of [home, away]) {
		const p = { ...fixture(4, 32, "rush", "left end", 6), start: { team, yardsToEndzone: 68 } };
		const { ball, playerGroups } = frame(p, playTiming(p).contact!);
		assert.equal(ball.position.z < 0, team === away);
		assert.equal(playerGroups[team === away ? 6 : 17].position.x, team === away ? 38 : 62);
	}
});

test("kicks finish high, wide or blocked according to the ruling", () => {
	const good = fixture(5, 74, "field-goal-good", "", 0);
	const arrival = playTiming(good).arrival;
	assert.ok(frame(good, arrival).ball.position.y > 4);
	assert.ok(
		frame(fixture(6, 74, "extra-point-missed", "Extra point missed wide left", 0), 1).ball
			.position.z < -3,
	);
	assert.ok(frame(fixture(7, 74, "field-goal-blocked", "", 0), 1).ball.position.x <= 74);
});
test("an unrecovered fumble stays where the carrier lost it", () => {
	const play = fixture(8, 35, "rush", "FUMBLES", 14);
	assert.equal(frame(play, 0.7).ball.position.x, frame(play, 1).ball.position.x);
});
test("named participants leave other starters in their defensive positions", () => {
	const roster = ["CB", "DT"].map((abbreviation, id) => ({
		team: home,
		id,
		position: { abbreviation },
		starter: true,
	}));
	const rush = fixture(9, 35, "rush", "up the middle", 2);
	const plays = preparePlays(
		[rush, { ...rush, participants: [{ type: "tackler", athlete: roster[1] }] }],
		[away, home],
		roster,
	);
	for (const p of plays) {
		assert.equal(p.starters?.[8]?.id, 0);
	}
});

test("a no-gain interception stays at the catch spot", () => {
	const p = {
		...fixture(
			3,
			47,
			"pass-interception-return",
			"pass deep left INTERCEPTED by J.Battle at CIN 23. J.Battle to CIN 23 for no gain",
			0,
		),
		id: "4018731452941",
		end: { team: home, yardsToEndzone: 77 },
	};
	const timing = playTiming(p);
	for (const time of [timing.arrival, timing.contact!]) {
		const { ball, playerGroups } = frame(p, time);
		assert.equal(ball.position.x, 77);
		assert.equal(playerGroups[18].position.x, 77);
	}
});

test("Cook's return and Cincinnati's next drive attack the same end", () => {
	const pick = {
		...fixture(
			1,
			75,
			"pass-interception-return",
			"pass short middle INTERCEPTED by B.Cook at CIN 18. B.Cook to CIN 36 for 18 yards",
			18,
		),
		period: { number: 4 },
		end: { team: home, yardsToEndzone: 64 },
	};
	const timing = playTiming(pick);
	assert.equal(frame(pick, timing.arrival).ball.position.x, 18);
	assert.equal(frame(pick, timing.contact!).ball.position.x, 36);
	const run = {
		...fixture(2, 36, "rush", "middle", 5),
		period: pick.period,
		start: { team: home, yardsToEndzone: 64 },
	};
	const snap = frame(run, 0);
	assert.equal(snap.lineOfScrimmage.position.x, 36);
	assert.equal(snap.gainLine.position.x, 46);
	assert.equal(frame(run, playTiming(run).contact!).ball.position.x, 41);
	assert.equal(
		frame({ ...run, period: { number: 3 } }, playTiming(run).contact!).ball.position.x,
		59,
	);
});
