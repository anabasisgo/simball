export interface TeamRef {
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
	yardsToEndzone?: number | string | null;
	team?: TeamRef;
	distance?: number | string;
	down?: number;
	shortDownDistanceText?: string;
	downDistanceText?: string;
	possessionText?: string;
}
export interface Play {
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
	entities: { plays: Record<string, Play> };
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
