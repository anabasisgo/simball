import assert from "node:assert/strict";
import test from "node:test";

import { playClock, startReplay } from "../src/replay";
import type { Play } from "../src/types";
import type { ReplayUI } from "../src/ui";

test("walking back overlaps only active slow-motion time", (t) => {
	let frame: FrameRequestCallback = () => {};
	const original = globalThis.requestAnimationFrame;
	globalThis.requestAnimationFrame = (callback) => {
		frame = callback;
		return 1;
	};
	t.after(() => {
		globalThis.requestAnimationFrame = original;
	});
	let actions!: Parameters<ReplayUI["bindControls"]>[0];
	let clock = "";
	let replay = false;
	let walking = false;
	let skipVisible = false;
	let current: Play | undefined;
	let progress = 0;
	const plays = [1, 2].map((sequenceNumber) => ({
		sequenceNumber,
		clock: { displayValue: sequenceNumber === 1 ? "10:01" : "9:57" },
		type: { text: "Rush" },
	}));
	const resets: { play?: Play; seconds: number }[] = [];
	startReplay(
		plays,
		{
			update(play, time) {
				current = play;
				progress = time;
			},
			isTransitioning: () => walking,
			walkProgress: () => (walking ? 0.5 : 1),
			skipTransition() {
				walking = false;
			},
			reset() {},
			setWide() {},
			beginTransition(play, seconds = 0) {
				walking = true;
				resets.push({ play, seconds });
			},
		},
		{
			showWalkSkip(visible) {
				skipVisible = visible;
			},
			setPlays() {},
			setPlaying() {},
			ready() {},
			showPlay() {},
			showClock(value) {
				clock = value;
			},
			showReplay(active: boolean) {
				replay = active;
			},
			bindControls(value: typeof actions) {
				actions = value;
			},
		},
		{
			update(_play, _progress, _running, transitioning) {
				assert.equal(transitioning, walking);
			},
		},
	);
	actions.toggle();
	let now = performance.now();
	function tick(n: number) {
		for (let i = 0; i < n; i++) {
			frame((now += 100));
		}
	}
	tick(27);
	assert.equal(clock, "9:59");
	actions.toggle();
	tick(12);
	assert.equal(clock, "9:59");
	actions.toggle();
	tick(33);
	assert.equal(clock, "9:57");
	assert.ok(replay);
	assert.equal(skipVisible, false);
	actions.toggle();
	tick(30);
	actions.toggle();
	tick(49);
	assert.ok(skipVisible);
	actions.toggle();
	actions.skipWalk();
	tick(2);
	assert.equal(skipVisible, false);
	assert.equal(current, plays[1]);
	assert.equal(progress, 0);
	actions.toggle();
	tick(1);
	assert.ok(progress > 0);
	assert.equal(resets.length, 1);
	assert.equal(resets[0].play, plays[0]);
	assert.ok(Math.abs(resets[0].seconds - 5.2) < 0.11);
});

test("live playback waits, resumes, and respects pause across inserts", (t) => {
	let frame!: FrameRequestCallback;
	const original = globalThis.requestAnimationFrame;
	globalThis.requestAnimationFrame = (cb) => {
		frame = cb;
		return 1;
	};
	t.after(() => {
		globalThis.requestAnimationFrame = original;
	});
	let controls!: Parameters<ReplayUI["bindControls"]>[0];
	let selected = 0;
	let waiting = false;
	let playing = false;
	const plays = [1, 2, 3, 4, 5, 6].map((sequenceNumber) => ({ sequenceNumber }));
	const update = startReplay(
		plays.slice(0, 4),
		{
			update() {},
			isTransitioning: () => false,
			walkProgress: () => 1,
			skipTransition() {},
			reset() {},
			setWide() {},
			beginTransition() {},
		},
		{
			showWalkSkip() {},
			setPlays() {},
			setPlaying(active, hold) {
				playing = active;
				waiting = !!hold;
			},
			ready() {},
			showClock() {},
			showPlay(play) {
				selected = Number(play.sequenceNumber);
			},
			showReplay() {},
			bindControls(actions) {
				controls = actions;
			},
		},
		{ update() {} },
		true,
	);
	let now = performance.now();
	function run() {
		for (let i = 0; i < 500; i++) {
			frame((now += 100));
		}
	}
	assert.equal(selected, 2);
	run();
	assert.ok(waiting && playing);
	update(plays.slice(0, 5));
	run();
	assert.equal(selected, 5);
	controls.toggle();
	update([{ sequenceNumber: 0 }, ...plays]);
	run();
	assert.equal(selected, 5);
	controls.toggle();
	update(plays, false);
	run();
	assert.equal(selected, 6);
	assert.equal(playing, false);
});

test("clock separates snap-to-whistle time from runoff", () => {
	const play = {
		sequenceNumber: 1,
		clock: { displayValue: "14:52" },
		type: { text: "Rush" },
		statYardage: 11,
		period: { number: 1 },
	};
	const next = { ...play, clock: { displayValue: "14:17" } };
	assert.equal(playClock(play, next, 0.15), 892);
	assert.equal(playClock(play, next, 1), 888);
	assert.equal(playClock(play, { ...next, clock: { displayValue: "14:46" } }, 1), 886);
	assert.equal(playClock(play, play, 1), 892);
	assert.equal(playClock(play, { ...play, period: { number: 2 } }, 1), 888);
});
