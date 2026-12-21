import type { CaptureRecord, GameState, PatchOperation } from "./types";

function pointer(root: unknown, path: string): [Record<string, unknown> | unknown[], string] {
	const parts = path
		.slice(1)
		.split("/")
		.map((s) => s.replace(/~1/g, "/").replace(/~0/g, "~"));
	let parent: unknown = root;
	for (const part of parts.slice(0, -1)) {
		if (parent == null || typeof parent !== "object" || !(part in parent))
			throw Error(`Invalid patch path: ${path}`);
		parent = (parent as Record<string, unknown>)[part];
	}
	if (parent == null || typeof parent !== "object") throw Error(`Invalid patch path: ${path}`);
	return [parent as Record<string, unknown> | unknown[], parts.at(-1)!];
}
function applyPatch(root: unknown, ops: PatchOperation[]) {
	for (const op of ops) {
		const [container, key] = pointer(root, op.path);
		const parent = container as Record<string, unknown>;
		let value = op.value;
		if (op.op === "copy" || op.op === "move") {
			const [sourceContainer, sourceKey] = pointer(root, op.from!);
			const source = sourceContainer as Record<string, unknown>;
			value = structuredClone(source[sourceKey]);
			if (op.op === "move") {
				if (Array.isArray(sourceContainer)) sourceContainer.splice(Number(sourceKey), 1);
				else delete source[sourceKey];
			}
		}
		if (op.op === "remove") {
			if (Array.isArray(container)) container.splice(Number(key), 1);
			else delete parent[key];
		} else if (op.op === "add" || op.op === "copy" || op.op === "move") {
			if (Array.isArray(container))
				container.splice(key === "-" ? container.length : Number(key), 0, value);
			else parent[key] = value;
		} else if (op.op === "replace") parent[key] = value;
		else if (op.op !== "test") throw Error(`Unsupported patch operation: ${op.op}`);
	}
}
export function parseCapture(text: string) {
	const records: CaptureRecord[] = text
		.split(/\r?\n/)
		.filter((line) => line.trim())
		.map((line) => JSON.parse(line));
	const checkpoints = records.filter(
		(r) => r.type === "checkpoint" && !Array.isArray(r.data) && r.data?.entities?.plays,
	);
	if (!checkpoints.length) throw Error("No game checkpoint with plays was found.");
	const checkpoint = checkpoints.at(-1)!;
	const state = structuredClone(checkpoint.data) as GameState;
	const updates = records
		.filter(
			(r) =>
				(r.type === "update" || r.type === "replay") &&
				r.topic === checkpoint.topic &&
				Number(r.messageId) > Number(checkpoint.messageId),
		)
		.sort((a, b) => Number(a.messageId) - Number(b.messageId));
	const seen = new Set();
	for (const update of updates) {
		if (seen.has(String(update.messageId))) continue;
		seen.add(String(update.messageId));
		applyPatch(state, update.data as PatchOperation[]);
	}
	const plays = Object.values(state.entities.plays)
		.filter((p) => p && p.sequenceNumber != null)
		.sort((a, b) => Number(a.sequenceNumber) - Number(b.sequenceNumber));
	if (!plays.length) throw Error("The checkpoint contains no playable events.");
	return { state, plays };
}
