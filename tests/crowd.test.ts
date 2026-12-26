import assert from "node:assert/strict";
import { test } from "node:test";

import { crowdResponse } from "../src/crowd";
const home = { id: 1, abbreviation: "H" };
const previous = { sequenceNumber: 1, homeScore: 7, awayScore: 7 };
const play = { ...previous, sequenceNumber: 2, start: { team: { id: 2 }, down: 3 } };
test("home fans rally on defensive downs and cheer a stop", () => {
	assert.deepEqual(crowdResponse({ ...play, type: { text: "Sack" } }, previous, home), {
		defense: true,
		reaction: "cheer",
	});
	assert.equal(
		crowdResponse({ ...play, type: { text: "Timeout" } }, previous, home).defense,
		false,
	);
});
test("score changes take priority over possession", () => {
	assert.equal(crowdResponse({ ...play, homeScore: 13 }, previous, home).reaction, "score");
	assert.equal(crowdResponse({ ...play, awayScore: 10 }, previous, home).reaction, "boo");
});

test("incompletions mix both crowds with the home fans louder", () => {
	for (const id of [1, 2, undefined]) {
		const response = crowdResponse(
			{ ...play, start: { team: { id }, down: 3 }, type: { text: "Pass Incompletion" } },
			previous,
			home,
		);
		assert.equal(response.reaction, "incomplete");
		assert.ok(response.aww > 0 && response.cheer > 0);
		assert.equal(Math.sign(response.aww - response.cheer), id === 1 ? 1 : id === 2 ? -1 : 0);
	}
});

test("touchdown celebrations follow the scoring team even on returns", () => {
	const touchdown = { ...play, type: { text: "Interception Return Touchdown" } };
	assert.equal(crowdResponse({ ...touchdown, homeScore: 13 }, previous, home).reaction, "score");
	assert.equal(crowdResponse({ ...touchdown, awayScore: 13 }, previous, home).reaction, "boo");
});
