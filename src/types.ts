export interface TeamRef {
	$ref?: string;
	$key?: string | number;
	id?: string | number;
}
export interface Team {
	id: string | number;
	abbreviation: string;
	location?: string;
	displayName?: string;
	color?: string;
}
export interface PlayPosition {
	yardLine?: number;
	yardsToEndzone?: number | string | null;
	team?: TeamRef;
	distance?: number | string;
	down?: number;
	shortDownDistanceText?: string;
	downDistanceText?: string;
	possessionText?: string;
}
export interface Athlete extends TeamRef {
	starter?: boolean;
	shortName?: string;
	displayName?: string;
	jersey?: string;
	team?: TeamRef;
	athletePosition?: { abbreviation?: string };
	position?: { abbreviation?: string };
}
export interface Play {
	id?: string;
	wallclock?: string;
	afterCatchYardage?: number | null;
	yardsAfterCatch?: number;
	participants?: { type: string; athlete?: Athlete; order?: number }[];
	penalty?: {
		yards?: number;
		status?: { slug?: string };
		type?: { slug?: string };
		team?: TeamRef;
	};
	review?: {
		isUpheld?: boolean;
		text?: string;
		type?: { slug?: string };
		outcome?: { slug?: string };
	};
	scoringPlay?: boolean;
	scoreValue?: number;
	turnover?: boolean;
	starters?: Athlete[];
	hash?: number;

	sequenceNumber: number | string;
	awayScore?: number | string;
	homeScore?: number | string;
	clock?: { displayValue?: string };
	period?: { number?: number };
	shortText?: string;
	text?: string;
	type?: { text?: string; slug?: string };
	start?: PlayPosition;
	end?: PlayPosition;
	team?: TeamRef;
	statYardage?: number | string;
}
export interface GameState {
	header?: { competitions?: { status?: { type?: { state?: string } } }[] };
	entities: { athletes?: Record<string, Athlete>; plays: Record<string, Play> };
	boxscore?: { teams?: { homeAway: string; team: Team }[] };
}
export interface PatchOperation {
	op: string;
	path: string;
	from?: string;
	value?: unknown;
}
export interface CaptureRecord {
	type: string;
	topic: string;
	messageId: string | number;
	data: GameState | PatchOperation[];
}

export interface LiveUpdate {
	snapshot?: boolean;
	plays: Play[];
	removed?: string[];
	final: boolean;
}
