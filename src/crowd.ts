import { playKind, playSituation } from "./simulation";
import type { Play, Team } from "./types";
export function crowdResponse(play: Play, previous: Play | undefined, home: Team) {
	const kind = playKind(play);
	const s = playSituation(play);
	const ref = play.start?.team ?? play.team;
	const id = ref?.$key ?? ref?.id;
	const homeBall = String(id) === String(home.id);
	const defense = id != null && !homeBall && !s.kick && !s.event && Number(play.start?.down) >= 3;
	// A return can score for the team that started without the ball.
	const homePoints = Number(play.homeScore) - Number(previous?.homeScore);
	const awayPoints = Number(play.awayScore) - Number(previous?.awayScore);
	if (homePoints > 0 || awayPoints > 0) {
		return { defense, reaction: homePoints > 0 ? "score" : "boo" } as const;
	}
	if (s.incomplete) {
		const aww = id == null ? 0.22 : homeBall ? 0.36 : 0.11;
		const cheer = id == null ? 0.22 : homeBall ? 0.09 : 0.32;
		return { defense, reaction: "incomplete", aww, cheer } as const;
	}
	if (id == null || s.event) {
		return { defense, reaction: null };
	}
	const turnover = /interception|fumble-recovery-opponent/.test(kind);
	if (s.scoring || /field-goal-good|extra-point-good|safety/.test(kind)) {
		return {
			defense,
			reaction: homeBall !== (turnover || kind.includes("safety")) ? "score" : "boo",
		} as const;
	}
	const stopped = s.sack || s.end < s.start || /missed/.test(kind);
	const gain = s.end - s.start;
	const big = turnover || (!s.kick && gain > 18);
	const goodForHome = homeBall !== (stopped || turnover);
	const cheer =
		goodForHome && (big || (defense && stopped) || s.sack || (!s.kick && Math.abs(gain) >= 5));
	return { defense, reaction: cheer ? (big ? "roar" : "cheer") : null } as const;
}
