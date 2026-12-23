import assert from "node:assert/strict";
import { test } from "node:test";

import { crowdResponse } from "../src/crowd";
const home = { id: 1, abbreviation: "H" };
const previous = { sequenceNumber: 1, homeScore: 7, awayScore: 7 };
const play = { ...previous, sequenceNumber: 2, start: { team: { id: 2 }, down: 3 } };
test("home fans rally on defensive downs and cheer a stop", () => {
	assert.deepEqual(
		crowdResponse({ ...play, type: { text: "Pass Incompletion" } }, previous, home),
		{ defense: true, reaction: "cheer" },
	);
	assert.equal(
		crowdResponse({ ...play, type: { text: "Timeout" } }, previous, home).defense,
		false,
	);
});
test("score changes take priority over possession", () => {
	assert.equal(crowdResponse({ ...play, homeScore: 13 }, previous, home).reaction, "score");
	assert.equal(crowdResponse({ ...play, awayScore: 10 }, previous, home).reaction, "boo");
});
