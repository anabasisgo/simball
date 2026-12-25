import type { CaptureRecord, GameState, PatchOperation } from "./types";

function pointer(root: unknown, path: string): [Record<string, unknown> | unknown[], string] {
	const parts = path
		.slice(1)
		.split("/")
		.map((s) => s.replace(/~1/g, "/").replace(/~0/g, "~"));
	let parent: unknown = root;
	for (const part of parts.slice(0, -1)) {
		if (parent == null || typeof parent !== "object" || !Object.hasOwn(parent, part)) {
			throw Error(`Invalid patch path: ${path}`);
		}
		parent = (parent as Record<string, unknown>)[part];
	}
	if (parent == null || typeof parent !== "object") {
		throw Error(`Invalid patch path: ${path}`);
	}
	return [parent as Record<string, unknown> | unknown[], parts.at(-1)!];
}
function applyPatch(root: unknown, ops: PatchOperation[]) {
	for (const op of ops) {
		const [container, key] = pointer(root, op.path);
		const parent = container as Record<string, unknown>;
		if (key === "__proto__") {
			throw Error("Invalid patch key");
		}
		let value = structuredClone(op.value);
		if (op.op === "copy" || op.op === "move") {
			const [sourceContainer, sourceKey] = pointer(root, op.from!);
			const source = sourceContainer as Record<string, unknown>;
			value = structuredClone(source[sourceKey]);
			if (op.op === "move") {
				if (Array.isArray(sourceContainer)) {
					sourceContainer.splice(Number(sourceKey), 1);
				} else {
					delete source[sourceKey];
				}
			}
		}
		if (op.op === "remove") {
			if (Array.isArray(container)) {
				container.splice(Number(key), 1);
			} else {
				delete parent[key];
			}
		} else if (op.op === "add" || op.op === "copy" || op.op === "move") {
			if (Array.isArray(container)) {
				container.splice(key === "-" ? container.length : Number(key), 0, value);
			} else {
				parent[key] = value;
			}
		} else if (op.op === "replace") {
			parent[key] = value;
		} else if (op.op !== "test") {
			throw Error(`Unsupported patch operation: ${op.op}`);
		}
	}
}

// Checkpoints can arrive after their updates. Keep the patches since the
// checkpoint so a late message can be inserted in sequence and replayed.
export function createCapture() {
	let checkpoint: CaptureRecord | undefined;
	let state: GameState | undefined;
	let lastId = -Infinity;
	const updates = new Map<number, CaptureRecord>();

	return (record: CaptureRecord) => {
		const id = Number(record.messageId);
		if (!Number.isFinite(id)) {
			return;
		}
		if (
			record.type === "checkpoint" &&
			!Array.isArray(record.data) &&
			record.data?.entities?.plays
		) {
			if (
				checkpoint &&
				checkpoint.topic === record.topic &&
				id <= Number(checkpoint.messageId)
			) {
				return;
			}
			checkpoint = record;
			state = undefined;
			for (const [key, update] of updates) {
				if (key <= id || update.topic !== record.topic) {
					updates.delete(key);
				}
			}
		} else if (record.type === "update" || record.type === "replay") {
			if (
				checkpoint &&
				(checkpoint.topic !== record.topic || id <= Number(checkpoint.messageId))
			) {
				return;
			}
			if (updates.has(id)) {
				return;
			}
			updates.set(id, record);
			if (id < lastId) {
				state = undefined;
			}
		} else {
			return;
		}
		if (!checkpoint) {
			return;
		}
		try {
			if (!state) {
				state = structuredClone(checkpoint.data) as GameState;
				for (const key of [...updates.keys()].sort((a, b) => a - b)) {
					applyPatch(state, updates.get(key)!.data as PatchOperation[]);
				}
				lastId = Math.max(Number(checkpoint.messageId), ...updates.keys());
			} else {
				applyPatch(state, record.data as PatchOperation[]);
				lastId = id;
			}
			const plays = Object.values(state.entities.plays)
				.filter((p) => p?.sequenceNumber != null)
				.sort((a, b) => Number(a.sequenceNumber) - Number(b.sequenceNumber));
			return { state, plays };
		} catch (error) {
			state = undefined;
			throw error;
		}
	};
}
