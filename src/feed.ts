import { createCapture } from "./capture";
import type { CaptureRecord, LiveUpdate, Play, TeamRef } from "./types";

function ref(team?: TeamRef) {
	return team && { id: team.id ?? team.$key };
}

export function replayPlay(p: Play): Play {
	const { sequenceNumber, awayScore, homeScore, shortText, text, statYardage, start, end } = p;
	return {
		sequenceNumber,
		awayScore,
		homeScore,
		shortText,
		text,
		statYardage,
		clock: p.clock && { displayValue: p.clock.displayValue },
		period: p.period && { number: p.period.number },
		type: p.type && { text: p.type.text, slug: p.type.slug },
		team: ref(p.team),
		start: start && {
			team: ref(start.team),
			yardsToEndzone: start.yardsToEndzone,
			down: start.down,
			distance: start.distance,
			shortDownDistanceText: start.shortDownDistanceText,
			downDistanceText: start.downDistanceText,
			possessionText: start.possessionText,
		},
		end: end && { team: ref(end.team), yardsToEndzone: end.yardsToEndzone },
	};
}

export function createFeed() {
	const capture = createCapture();
	let latest: LiveUpdate | undefined;
	let previous = new Map<string, string>();
	return {
		snapshot: () => latest,
		push(record: CaptureRecord): LiveUpdate | undefined {
			const result = capture(record);
			if (!result) {
				return;
			}
			const final = result.state.header?.competitions?.[0]?.status?.type?.state === "post";
			const initial = !latest;
			const plays = result.plays.map(replayPlay);
			const next = new Map<string, string>();
			const changed = plays.filter((play) => {
				const key = String(play.sequenceNumber);
				const json = JSON.stringify(play);
				next.set(key, json);
				return previous.get(key) !== json;
			});
			const removed = [...previous.keys()].filter((key) => !next.has(key));
			if (latest?.final === final && !changed.length && !removed.length) {
				return;
			}
			previous = next;
			latest = { plays, final };
			return {
				...(initial ? { snapshot: true } : {}),
				plays: changed,
				removed: removed.length ? removed : undefined,
				final,
			};
		},
	};
}
