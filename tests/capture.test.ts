import assert from "node:assert/strict";
import test from "node:test";

import { createCapture } from "../src/capture";

const checkpoint = {
	type: "checkpoint",
	topic: "game",
	messageId: 1,
	data: { entities: { plays: { a: { sequenceNumber: 2 } } } },
};
function update(messageId: number) {
	return {
		type: "update",
		topic: "game",
		messageId,
		data: [{ op: "add", path: "/entities/plays/a/homeScore", value: messageId }],
	};
}

test("buffers updates before a checkpoint and ignores duplicate replays", () => {
	const capture = createCapture();
	capture(update(3));
	capture(update(2));
	assert.equal(capture(checkpoint)?.plays[0].homeScore, 3);
	assert.equal(capture({ ...update(3), type: "replay" }), undefined);
	assert.equal(capture({ ...update(4), topic: "other" }), undefined);
	assert.equal(capture(update(4))?.plays[0].homeScore, 4);
});

test("replays late updates in order and resets on a newer checkpoint", () => {
	const capture = createCapture();
	capture(checkpoint);
	capture(update(3));
	assert.equal(capture(update(2))?.plays[0].homeScore, 3);
	assert.deepEqual(capture({ ...checkpoint, messageId: 4 })?.plays, [{ sequenceNumber: 2 }]);
	assert.equal(capture(update(3)), undefined);
});

test("sorts added plays by sequence", () => {
	const capture = createCapture();
	capture(checkpoint);
	const result = capture({
		...update(2),
		data: [{ op: "add", path: "/entities/plays/b", value: { sequenceNumber: "1" } }],
	});
	assert.deepEqual(
		result?.plays.map((play) => play.sequenceNumber),
		["1", 2],
	);
});
