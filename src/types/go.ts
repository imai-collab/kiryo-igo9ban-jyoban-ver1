export type StoneColor = 'B' | 'W';

export type IntersectionState = StoneColor | null;

/** 0-indexed coordinates: x in [0..8] (A..J skipping I), y in [0..8] (9..1 top to bottom) */
export interface Point {
  x: number;
  y: number;
}

export type AppMode = 'guide' | 'quiz' | 'free';

export type Difficulty = 'beginner' | 'elementary';

export type MoveGrade = 'best' | 'good' | 'bad';

export type GamePhase = '布石' | '定石' | '中盤への展開';

export type ClearMark = '✓' | '△' | '⭕️' | '▲';

export interface MoveRecord {
  moveNumber: number;
  color: StoneColor;
  coord: string | null; // null represents pass
  point: Point | null;
  captured: number;
  note?: string;
}

export interface BoardState {
  grid: IntersectionState[][]; // [y][x]
  turn: StoneColor;
  captures: { B: number; W: number };
  moveCount: number;
  lastMove: Point | null;
  koPoint: Point | null;
  previousBoardHash: string | null;
  history: MoveRecord[];
  /** Stores move number of the latest stone occupying each intersection */
  moveNumbers: (number | null)[][];
  consecutivePasses: number;
}

export interface QuizCandidate {
  coord: string;
  grade: MoveGrade;
  label: string;
  reason: string;
  shapeName?: string;
}

export interface JosekiStep {
  moveNumber: number;
  color: StoneColor;
  coord: string;
  shapeName: string;
  phase: GamePhase;
  summary: string;
  purpose: string;
  merit: string;
  demerit: string;
  /** Optional quiz prompt presented BEFORE this move is played (for user practice) */
  quizPrompt?: string;
  candidates?: QuizCandidate[];
  /** Suggested big points (大場) or follow-up concept */
  bigPointHint?: string;
}

export interface JosekiBranchStone {
  color: StoneColor;
  coord: string;
  label: string;
  note: string;
}

export interface JosekiBranch {
  id: string;
  title: string;
  atStep: number; // Show branch overlay when board is at this move count
  description: string;
  stones: JosekiBranchStone[];
}

export interface JosekiLesson {
  id: string;
  title: string;
  shortTitle: string;
  category: '星' | '小目' | '布石' | '中盤';
  difficulty: Difficulty;
  summary: string;
  goal: string;
  keyPrinciple: string;
  /** Primary side practiced by the user in quiz mode ('B' default, 'W' for White-perspective lessons) */
  playerColor?: StoneColor;
  steps: JosekiStep[];
  branches: JosekiBranch[];
}

export interface CoachFeedback {
  phase: GamePhase;
  headline: string;
  priorityCheck: string;
  shapeCheck: string;
  nextStepHint: string;
  grade?: MoveGrade;
  moveCoord?: string;
}

export interface CoachApiResponse {
  source: 'gemini' | 'fallback';
  fallbackReason?: 'missing_key' | 'upstream_error';
  phase: GamePhase;
  headline: string;
  reasoning: string;
  priorityAdvice: string;
  shapeAdvice: string;
  bigPointAdvice: string;
  suggestedCoords: string[];
}
