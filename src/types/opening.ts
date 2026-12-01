export type BrushColor = 'green' | 'red' | 'yellow' | 'blue';
export type PlayerColor = 'white' | 'black';
export type OpeningId = string;
export type OpeningFamilyId = string;

export type OpeningFilterValue =
  | { kind: 'all' }
  | { kind: 'family'; familyId: OpeningFamilyId }
  | { kind: 'opening'; openingId: OpeningId };

export interface OpeningFamily {
  id: OpeningFamilyId;
  title: string;
  shortTitle: string;
  playerColor: PlayerColor;
  rootHint: string;
  deckIds: OpeningId[];
}

export interface BoardArrow {
  orig: string;
  dest: string;
  brush: BrushColor;
}

export interface BoardHighlight {
  square: string;
  brush: BrushColor;
}

export interface ExpectedMove {
  san: string;
  uci: string;
}

export interface CommonMistake {
  moveSan: string;
  refutationSan: string;
  reason: string;
}

export interface BookAlternative {
  san: string;
  note: string;
}

export interface OpponentReply {
  san: string;
  uci: string;
  weight: number;
  nextNodeId: string;
}

/**
 * Graph node keyed by normalized FEN (board, turn, castling, en passant)
 * so transpositions across move orders merge into a single canonical node.
 */
export interface OpeningNode {
  id: string;
  openingId: OpeningId;
  playerColor: PlayerColor;
  fen: string;
  moveNumber: number;
  branchName: string;
  turn: 'w' | 'b';
  expectedMove?: ExpectedMove;
  conceptTitle?: string;
  explanation?: string;
  arrows?: BoardArrow[];
  highlights?: BoardHighlight[];
  commonMistakes?: CommonMistake[];
  bookAlternatives?: BookAlternative[];
  whyNotAlternative?: string;
  opponentReplies?: OpponentReply[];
  nextNodeId?: string;
}

export type TrainingStrictness = 'strict' | 'flexible';
export type DefenseGroup = 'e6' | 'c6' | 'dxc4' | 'other' | string;
export type RepertoireTier = 1 | 2 | 3;
export type TrainingFormat =
  | 'mixed'
  | 'single'
  | 'chunks'
  | 'chunks_3'
  | 'chunks_4'
  | 'chunks_5';

export type TrainingScope =
  | { kind: 'all' }
  | { kind: 'family'; familyId: OpeningFamilyId }
  | { kind: 'opening'; openingId: OpeningId }
  | { kind: 'group'; openingId?: OpeningId; group: string }
  | { kind: 'branch'; openingId?: OpeningId; branchId: string };

export type OpeningGraph = Record<string, OpeningNode>;

export interface OpeningBranch {
  id: string;
  openingId: OpeningId;
  playerColor: PlayerColor;
  name: string;
  shortName: string;
  eco: string;
  replyGroup: string;
  defenseGroup: DefenseGroup;
  tier: RepertoireTier;
  poolShare: number;
  description: string;
  /** First opponent reply SAN from the root position (for White) or opening response */
  rootReplySan: string;
  /** Full canonical move sequence (SAN) from move 1 for display & line stepping */
  canonicalMoves: string[];
}

export type StudyMode = 'learn' | 'test';
export type AppViewMode = 'train' | 'explore' | 'sparring' | 'map';
export type AnalyticsSection =
  | 'review'
  | 'analytics'
  | 'leaks'
  | 'heatmap'
  | 'stats';

export type FsrsStatus = 'new' | 'learning' | 'review' | 'mastered';

export interface SerializedFsrsCard {
  due: string;
  stability: number;
  difficulty: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  learning_steps: number;
  state: number;
  last_review?: string;
}

/**
 * Full ts-fsrs card + latency telemetry stored per OpeningNode.id in localStorage.
 */
export interface NodeProgressRecord {
  nodeId: string;
  card: SerializedFsrsCard;
  attempts: number;
  lapses: number;
  avgLatencyMs: number;
  lastReviewedAt: string | null;
  status: FsrsStatus;
}

export type ProgressMap = Record<string, NodeProgressRecord>;

export interface ColdStartContext {
  nodeId: string;
  openingId: OpeningId;
  playerColor: PlayerColor;
  branchId: string;
  branchName: string;
  defenseGroup: DefenseGroup;
  tier: RepertoireTier;
  plyIndex: number;
  poolShare: number;
  moveNumber: number;
  preBlackFen: string;
  preBlackLastMove: [string, string];
  blackMoveSan: string;
  blackMoveFrom: string;
  blackMoveTo: string;
  targetFen: string;
}

export type ColdStartEntry = ColdStartContext;

export interface MnemonicNote {
  text: string;
  updatedAt: string;
}

export interface DailyActivity {
  reviews: number;
  correct: number;
  sparringGames: number;
  blitzRuns: number;
  newLearned?: number;
}

export interface PlanQuizRecord {
  lastAnsweredAt: string;
  nextDueAt: string;
  streak: number;
  lastQuestionIndex?: number;
}

export interface UserProfile {
  updatedAt: string;
  notes: Record<string, MnemonicNote>;
  dailyStats: Record<string, DailyActivity>;
  blitzBestScore: number;
  dailyGoal: number;
  dailyNewLimit?: number;
  extraNewByDate?: Record<string, number>;
  extraNewUnlockedDate?: string;
  extraNewUnlockedCount?: number;
  planQuizHistory?: Record<string, PlanQuizRecord>;
  enabledOpeningIds?: OpeningId[];
  linkedAccounts: {
    lichess?: string;
    chesscom?: string;
  };
}

export type ExternalPlatform = 'lichess' | 'chesscom';

export type GameTermination =
  | 'checkmate'
  | 'resignation'
  | 'timeout'
  | 'draw'
  | 'abandoned'
  | 'other';

export type TimeControlClass =
  | 'bullet'
  | 'blitz'
  | 'rapid'
  | 'classical'
  | 'other';

export interface ExternalRatings {
  bullet?: number;
  blitz?: number;
  rapid?: number;
  classical?: number;
}

export interface ExternalPlayerProfile {
  username: string;
  platform: ExternalPlatform;
  ratings: ExternalRatings;
  avatarUrl?: string;
}

export interface ExternalGame {
  id: string;
  platform: ExternalPlatform;
  url: string;
  date: string;
  opponent: string;
  opponentName?: string;
  opponentRating: number | null;
  userRating?: number;
  timeClass: string;
  result: 'win' | 'draw' | 'loss';
  termination?: GameTermination;
  userColor?: PlayerColor;
  eco?: string;
  openingName?: string;
  playedAt?: number;
  moveCount?: number;
  platformAccuracy?: number;
  movesSan: string[];
}

export interface MiddlegameQuizOption {
  label: string;
  explanation: string;
}

export interface PlanQuiz {
  question: string;
  options: [MiddlegameQuizOption, MiddlegameQuizOption, MiddlegameQuizOption];
  correctIndex: 0 | 1 | 2;
}

export interface MiddlegamePlan {
  branchId: string;
  structureName: string;
  keyBreak: string;
  whitePlan: string[];
  blackCounterplay: string;
  planArrows: BoardArrow[];
  planHighlights: BoardHighlight[];
  planQuiz: PlanQuiz;
  planQuizzes: PlanQuiz[];
}

export interface OpeningDefenseGroup {
  id: string;
  label: string;
  moveHint?: string;
}

export interface OpeningDeck {
  id: OpeningId;
  familyId: OpeningFamilyId;
  title: string;
  shortTitle: string;
  subtitle: string;
  playerColor: PlayerColor;
  ecoRange: string;
  description: string;
  rootId: string;
  rootFen: string;
  rootMovesSan: string[];
  defenseGroups: OpeningDefenseGroup[];
  branches: OpeningBranch[];
  graph: OpeningGraph;
  coldStartMap: Record<string, ColdStartContext>;
  allDecisionIds: string[];
  branchDecisionIds: Record<string, string[]>;
  middlegamePlans: Record<string, MiddlegamePlan>;
}
