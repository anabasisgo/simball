import { createCapture } from "./capture";
import type { Athlete, CaptureRecord, LiveUpdate, Play, TeamRef } from "./types";

export const playKey = (p: Play) => String(p.id ?? p.sequenceNumber);
export function refId(r?: TeamRef) {
	return (
		r?.id ??
		r?.$key ??
		r?.$ref?.match(
			/^https?:\/\/sports\.core\.api\.espn\.com\/v2\/sports\/football\/leagues\/nfl\/(?:[^?#]+\/)?(?:teams|athletes|positions)\/(\d+)(?:\?.*)?$/,
		)?.[1]
	);
}
function ref(team?: TeamRef) {
	return team && { id: refId(team) };
}

export function replayPlay(p: Play, athletes?: Record<string, Athlete>): Play {
	const participants = p.participants
		?.filter((a) => a?.type)
		.map(({ type, order, athlete }) => {
			const id = refId(athlete);
			const a = athletes?.[String(id)] ?? athlete;
			return {
				type,
				order,
				athlete: a && {
					id,
					shortName: a.shortName,
					displayName: a.displayName,
					jersey: a.jersey,
					team: ref(a.team),
					position: {
						abbreviation: a.athletePosition?.abbreviation ?? a.position?.abbreviation,
					},
				},
			};
		});
	const pen = p.penalty;

	const { sequenceNumber, awayScore, homeScore, shortText, text, statYardage, start, end } = p;
	return {
		sequenceNumber,
		id: p.id == null ? undefined : String(p.id),
		wallclock: p.wallclock,
		yardsAfterCatch: p.afterCatchYardage ?? p.yardsAfterCatch,
		participants: participants?.length ? participants : undefined,
		scoringPlay: p.scoringPlay,
		scoreValue: p.scoreValue,
		turnover: p.turnover,
		penalty: pen && {
			yards: pen.yards,
			status: { slug: pen.status?.slug },
			type: { slug: pen.type?.slug },
			team: ref(pen.team),
		},
		review: p.review && {
			isUpheld: p.review.isUpheld,
			text: p.review.text,
			type: { slug: p.review.type?.slug },
			outcome: { slug: p.review.outcome?.slug },
		},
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
			yardLine: start.yardLine,
			yardsToEndzone: start.yardsToEndzone,
			down: start.down,
			distance: start.distance,
			shortDownDistanceText: start.shortDownDistanceText,
			downDistanceText: start.downDistanceText,
			possessionText: start.possessionText,
		},
		end: end && {
			team: ref(end.team),
			yardLine: end.yardLine,
			possessionText: end.possessionText,
			down: end.down,
			distance: end.distance,
			yardsToEndzone: end.yardsToEndzone,
		},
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
			const plays = result.plays.map((p) => replayPlay(p, result.state.entities.athletes));
			const next = new Map<string, string>();
			const changed = plays.filter((play) => {
				const key = playKey(play);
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
