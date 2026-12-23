import assert from "node:assert/strict";
import { test } from "node:test";

import { playTiming, playDuration } from "../src/simulation";
test("long and short completions allow time to land after contact", () => {
	for (const statYardage of [3, 75]) {
		const play = { sequenceNumber: 1, type: { slug: "pass-reception" }, statYardage };
		const timing = playTiming(play);
		assert.ok(
			timing.contact && timing.contact > timing.arrival && timing.contact < timing.ground,
		);
		assert.ok((timing.ground - timing.contact) * playDuration(play) > 0.5);
	}
});
test("no tackle cue for breaks, incompletions, kicks or scores", () => {
	for (const slug of ["timeout", "pass-incompletion", "kickoff", "rushing-touchdown"]) {
		assert.equal(playTiming({ sequenceNumber: 1, type: { slug } }).contact, null);
	}
});

test("ESPN drive summaries can omit the play slug", () => {
	for (const text of [
		"Pass Incompletion",
		"Kickoff",
		"End of Game",
		"Field Goal Good",
		"Rushing Touchdown",
	]) {
		assert.equal(playTiming({ sequenceNumber: 1, type: { text } }).contact, null);
	}
});
