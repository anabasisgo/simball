import { request, validId } from "./data";
import { refId } from "./feed";
import { clamp } from "./math";
import { playSituation } from "./playPlan";
import type { Athlete, Play, Team } from "./types";

export async function loadRoster(game: string, team: Team) {
	const id = String(team.id);
	if (!validId.test(game) || !validId.test(id)) {
		return [];
	}
	const base = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/" + id;
	const signal = AbortSignal.timeout(4000);
	const [roster, entries, charts] = await Promise.all([
		request<{ athletes: { items: Athlete[] }[] }>(base + "/roster", signal)
			.then((r) => r.athletes.flatMap((g) => g.items))
			.catch(() => []),
		request<{
			entries: {
				player?: Athlete;
				athlete?: Athlete;
				jersey?: string;
				didNotPlay?: boolean;
			}[];
		}>(
			`https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/${game}/competitions/${game}/competitors/${id}/roster`,
			signal,
		)
			.then((r) => r.entries ?? [])
			.catch(() => []),
		request<{ depthchart: { positions: Record<string, { athletes: Athlete[] }> }[] }>(
			base + "/depthcharts",
			signal,
		)
			.then((r) =>
				r.depthchart.flatMap((g) =>
					Object.values(g.positions).map((p) => p.athletes[0]?.id),
				),
			)
			.catch(() => []),
	]);
	const byId = new Map(roster.filter(Boolean).map((a) => [String(a.id), a]));
	const players = entries.length
		? entries
				.filter((e) => !e.didNotPlay)
				.map((e) => {
					const key = refId(e.player ?? e.athlete);
					const a = byId.get(String(key));
					return { ...a, id: key, jersey: e.jersey ?? a?.jersey };
				})
		: roster;
	return players
		.filter((a) => a?.id)
		.map((a) => ({ ...a, team: { id }, starter: charts.some((key) => key === a.id) }));
}
const compact = (s?: string) => s?.replace(/[.\s]/g, "").toLowerCase();
export function preparePlays(plays: Play[], teams: Team[], roster: Athlete[]) {
	const players = new Map<string, Athlete>();
	for (const a of roster) {
		players.set(String(a.id), a);
	}
	for (const p of plays) {
		for (const { athlete: a } of p.participants ?? []) {
			if (a?.id == null) {
				continue;
			}
			const key = String(a.id),
				old = players.get(key);
			players.set(key, {
				...old,
				...a,
				team: a.team ?? old?.team,
				jersey: a.jersey ?? old?.jersey,
				shortName: a.shortName ?? old?.shortName,
				position: a.position?.abbreviation ? a.position : old?.position,
			});
		}
	}
	// Index once per lineup. Ambiguous initials stay anonymous.
	const names = new Map<string, Athlete | null>();
	const defenses = new Map<string, Athlete[]>();
	const positions = "DT DT DT DE DE LB LB LB CB CB S".split(" ");
	for (const a of players.values()) {
		const team = String(refId(a.team));
		const key = team + ":" + compact(a.shortName);
		names.set(key, names.has(key) ? null : a);
		if (!a.starter) {
			continue;
		}
		const defense = defenses.get(team) ?? [];
		const position = a.position?.abbreviation
			?.replace(/^NT$/, "DT")
			.replace(/^[IOM]LB$/, "LB")
			.replace(/^[FS]S$/, "S");
		const slot = positions.findIndex((role, i) => !defense[i] && role === position);
		if (slot >= 0) {
			defense[slot] = a;
			defenses.set(team, defense);
		}
	}
	let hash = 0,
		last = "";
	return plays.map((raw) => {
		const offense = String(refId(raw.start?.team ?? raw.team) ?? "");
		if (offense && offense !== last) {
			hash = 0;
		}

		const s = playSituation(raw);
		const snapHash = hash;
		if (!s.event) {
			last = offense;
			if (!s.incomplete) {
				hash = s.kick || s.turnover ? 0 : clamp(hash + s.z, -3, 3);
			}
		}
		const defense = teams.find((t) => String(t.id) !== offense)?.id;

		const participants = (raw.participants ?? []).map((a) => ({
			...a,
			athlete: players.get(String(a.athlete?.id)) ?? a.athlete,
		}));
		function add(type: string, name: string | undefined, team: unknown) {
			if (!name || team == null) {
				return;
			}
			const athlete = names.get(team + ":" + compact(name));
			if (athlete && !participants.some((a) => a.athlete === athlete)) {
				participants.push({ type, athlete });
			}
		}
		add("pressure", s.pressure, defense);
		for (const name of s.tacklers) {
			add("tackler", name, s.interception || s.kick ? offense : defense);
		}
		const text = raw.text ?? "";
		if (s.kick) {
			if (!participants.some((a) => /kicker|punter/.test(a.type))) {
				add("kicker", text.match(/([A-Z]\.\S+) (?:kicks|punts)/)?.[1], offense);
			}
			if (s.returning && !participants.some((a) => /returner/.test(a.type))) {
				add("returner", text.match(/\. ([A-Z]\.\S+) (?:to|returns)/)?.[1], defense);
			}
		}

		if (!participants.some((a) => a.type === "receiver")) {
			add("receiver", text.match(/pass .*?(?:to|for) ([A-Z]\.\S+)/)?.[1], offense);
		}
		if (!participants.some((a) => /rusher|passer/.test(a.type))) {
			add(
				s.pass || s.sack ? "passer" : "rusher",
				text.match(/([A-Z]\.\S+) (?:pass|left|right|up the middle|sacked)/)?.[1],
				offense,
			);
		}
		return {
			...raw,
			hash: snapHash,
			participants,
			starters: s.kick ? undefined : defenses.get(String(defense)),
		};
	});
}
