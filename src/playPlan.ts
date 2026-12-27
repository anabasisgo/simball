import { clamp, mix } from "./math";
import type { Play, TeamRef } from "./types";
export const teamKey = (ref: TeamRef | undefined) => String(ref?.$key ?? ref?.id ?? "");
export function playKind(play: Play) {
	return (play.type?.slug || play.type?.text || "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
}
// Feed corrections replace the play object, so each revision gets fresh estimates.
export function perPlay<T extends object>(build: (p: Play) => T) {
	const cache = new WeakMap<Play, T>();
	return (p: Play) => {
		let value = cache.get(p);
		if (!value) {
			value = build(p);
			cache.set(p, value);
		}
		return value;
	};
}
export const playSituation = perPlay(derive);
function derive(p: Play) {
	const slug = playKind(p),
		text = (p.text ?? "").replace(/\s+/g, " ");
	const ruling = p.review?.isUpheld === false ? text.split(/REVERSED\.\s*/i).at(-1)! : text;
	const action = ruling.split(/\b(?:penalty|challenged|reviewed|injured|extra point)\b/i)[0];
	const penalty =
		p.penalty?.status?.slug ??
		(/offsetting/i.test(text)
			? "offsetting"
			: /declined/i.test(text)
				? "declined"
				: /penalty/i.test(text)
					? "accepted"
					: undefined);
	const event =
		/timeout|period|half|warning|end-of-game/.test(slug) ||
		/no play/i.test(text) ||
		penalty === "offsetting" ||
		(/penalty/.test(slug) && !/\b(pass|left|right|up the middle)\b/i.test(action));
	const kick = !event && /kickoff|punt|field-goal|extra-point/.test(slug);
	const fieldGoal = /field-goal|extra-point/.test(slug);
	const spike = /spik/i.test(action + slug),
		kneel = /kneel/i.test(action + slug);
	const sack = /sack/i.test(slug + action);
	const interception = /intercept/i.test(slug + action);
	const pass =
		!event && !sack && (spike || interception || /pass/.test(slug) || /\bpass\b/i.test(action));
	const incomplete = spike || /incomplet/i.test(slug + action);
	const start = clamp(
		p.start?.yardsToEndzone == null
			? Number(action.match(/from [A-Z]+ (\d+)/)?.[1] ?? 50)
			: 100 - Number(p.start.yardsToEndzone),
		0,
		100,
	);
	const from = teamKey(p.start?.team),
		to = teamKey(p.end?.team);
	const turnover = from && to ? from !== to : interception || p.turnover || (kick && !fieldGoal);
	const gain = Number(p.statYardage);
	const official = clamp(
		p.end?.yardsToEndzone != null
			? turnover
				? Number(p.end.yardsToEndzone)
				: 100 - Number(p.end.yardsToEndzone)
			: start + (gain || 0),
		0,
		100,
	);
	const touchback = /touchback/i.test(action);
	const blocked = fieldGoal && /blocked/i.test(slug + " " + ruling);
	const missed = fieldGoal && /miss|no[ -]good|wide/i.test(slug + " " + ruling);
	const landing = blocked
		? start
		: fieldGoal
			? 110
			: clamp(
					start + Number(action.match(/(?:kicks|punts) (\d+) yards/i)?.[1] ?? 45),
					0,
					109,
				);
	const end =
		event || incomplete
			? start
			: touchback && kick
				? landing
				: penalty === "accepted" && !turnover && Number.isFinite(gain)
					? clamp(start + gain, 0, 100)
					: official;
	const seed = Number(p.id) || Number(p.sequenceNumber) || 0;
	const lane = (fieldGoal ? ruling : action).match(
		/\b(left|right|middle)\b(?: (guard|tackle|end))?/i,
	);
	const direction = lane?.[1].toLowerCase();
	const side =
		direction === "middle" ? 0 : direction === "left" || (!direction && seed % 2) ? -1 : 1;
	const gap = lane?.[2]?.toLowerCase();
	const width = gap === "guard" ? 1.7 : gap === "tackle" ? 3.5 : gap === "end" ? 8 : 4;
	const out = /out of bounds|ran ob|pushed ob/i.test(action);
	const z = fieldGoal
		? missed
			? (side || 1) * 5
			: 0
		: out
			? (side || 1) * 26
			: sack || kneel || spike
				? 0
				: side * (pass ? 14 : width);
	const yac = p.yardsAfterCatch ?? p.afterCatchYardage;
	const estimated =
		pass &&
		!incomplete &&
		!interception &&
		yac != null &&
		Number.isFinite(gain) &&
		!/lateral|fumble|return/i.test(action + slug);
	const deep = /deep/i.test(action);
	const returnMatch = action.match(/INTERCEPTED.*? for (?:(-?\d+) yards?\b|no gain)/i);
	const returnYards = returnMatch ? Number(returnMatch[1] ?? 0) : NaN;
	const fumble = /fumble/i.test(action + slug);
	const recovery =
		fumble &&
		(/recover/i.test(action + slug) || p.participants?.some((a) => a.type === "recoverer"));
	const lateral = /lateral/i.test(action);
	let catchX = mix(start, end, deep ? 1 : 0.75);
	if (kick) {
		catchX = landing;
	} else if (interception && Number.isFinite(returnYards)) {
		catchX = clamp(end + returnYards, 0, 109);
	} else if (estimated) {
		catchX = clamp(start + gain - yac, -9, 109);
	} else if (spike) {
		catchX = start;
	} else if (incomplete || interception) {
		catchX = Math.min(109, start + (deep ? 20 : 4) + (seed % 7));
	}
	const returning =
		interception ||
		(kick && !fieldGoal && !touchback && /return| for (?:-?\d+ yards?|no gain)/i.test(action));
	const tacklers = action.match(/\(([A-Z]\.[^)]+)\)/)?.[1].split(/;\s*/) ?? [];
	return {
		returning,
		blocked,
		enforcement: penalty === "accepted" && end !== official && !event ? 1.55 : 0,
		pressure: action.match(/\[([^\]]+)\]/)?.[1],
		puntFormation: /punt formation/i.test(text),
		fumble,
		recovery,
		lateral,
		turnover,
		start,
		end,
		official,
		event,
		kick,
		fieldGoal,
		pass,
		sack,
		kneel,
		spike,
		interception,
		incomplete,
		touchback,
		penalty,
		side,
		z,
		out,
		catchX,
		tacklers,
		catchSource: estimated ? "yac" : "fallback",
		lane: lane?.[0],
		shotgun: /shotgun/i.test(action),
		eligible: /reported in as eligible/i.test(action),
		noHuddle: /no huddle/i.test(action),
		kickoff: kick && /kickoff/.test(slug),
		scoring: !event && p.scoringPlay !== false && /touchdown/.test(slug),
	};
}
/** Give long gains time to develop instead of moving every play at the same speed. */
export function playDuration(p: Play) {
	return playTiming(p).duration;
}
export const playTiming = perPlay(timingFor);
function timingFor(p: Play) {
	const s = playSituation(p);
	const contact = !(
		s.event ||
		s.scoring ||
		s.incomplete ||
		(s.kick && !s.returning) ||
		s.out ||
		s.kneel ||
		s.fumble ||
		s.lateral
	);
	const { start, end, catchX, enforcement } = s;
	const afterCatch = Math.abs(catchX - end);
	const duration =
		enforcement +
		(s.kick
			? Math.max(9, 6 + afterCatch / 7)
			: s.pass
				? Math.max(5.5, 3.8 + Math.abs(catchX - start) / 6 + afterCatch / 7)
				: clamp(3 + Math.abs(end - start) / 6, 5.5, 18));
	const known = p.participants?.filter((a) => /tackl|assist/.test(a.type)).length ?? 0;
	const helper =
		contact &&
		!s.returning &&
		(Math.max(known, s.tacklers.length) > 1 ||
			(!known && !s.tacklers.length && Number(p.sequenceNumber) % 3 === 1));
	return {
		duration,
		helper,
		snap: 0.15,
		release: 0.37,
		arrival:
			s.pass || s.kick
				? clamp(1 - (enforcement + 1.1 + afterCatch / 8) / duration, 0.52, 0.75)
				: 0.67,
		contact: contact ? 1 - (0.92 + enforcement) / duration : null,
		ground: 1 - (0.34 + enforcement) / duration,
	};
}
