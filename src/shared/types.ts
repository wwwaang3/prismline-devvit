export type Dir = 0 | 1 | 2 | 3; // 0: North, 1: East, 2: South, 3: West

/**
 * 3-bit additive spectral color mask:
 * 1 = Cyan, 2 = Amber, 4 = Magenta
 * 3 = Emerald (C+A), 5 = Violet (C+M), 6 = Coral (A+M), 7 = Prism White (C+A+M)
 */
export type ColorMask = number;
export type PrimaryColor = 1 | 2 | 4;

export type TileSpec =
  | { kind: 'empty' }
  | { kind: 'wall' }
  | { kind: 'emitter'; color: PrimaryColor; dir: Dir }
  | { kind: 'receiver'; target: ColorMask }
  | { kind: 'mirror'; rot: 0 | 1 } // 0: '/', 1: '\'
  | { kind: 'bend'; rot: Dir } // open corner: rot and (rot + 1) % 4
  | { kind: 'splitter'; rot: 0 | 1 } // 0: '/' dichroic +, 1: '\' dichroic +
  | { kind: 'combiner'; rot: Dir }; // outputs to rot from the other 3 faces

export type StageLabel = 'Warmup' | 'Core' | 'Master';

export type StagePuzzle = {
  stageIndex: 0 | 1 | 2;
  label: StageLabel;
  size: 5 | 6;
  par: number;
  optimalMoves: number;
  cells: TileSpec[];
};

export type DailyTriplet = {
  day: number;
  dateUtc: string;
  title: string;
  stages: [StagePuzzle, StagePuzzle, StagePuzzle];
};

export type CellBeams = {
  inEdges: [ColorMask, ColorMask, ColorMask, ColorMask];
  outEdges: [ColorMask, ColorMask, ColorMask, ColorMask];
  received: ColorMask;
};

export type SimulationResult = {
  solved: boolean;
  solvedReceivers: number;
  totalReceivers: number;
  cellBeams: CellBeams[];
  activeRotatables: number;
  totalRotatables: number;
};

export type DailyCommunityStats = {
  totalCompletions: number;
  averageMoves: number;
  moveHistogram: Record<string, number>;
  leaderboard: LeaderboardEntry[];
  isSimulated: boolean;
};

export type LeaderboardEntry = {
  username: string;
  totalMoves: number;
  stars: number;
  streak: number;
};

export type PlayerDailyProgress = {
  completed: boolean;
  totalMoves: number;
  stageMoves: [number, number, number];
  stars: number;
  sharedToReddit: boolean;
  shareGrid: string;
};

export type DailyApiResponse = {
  day: number;
  todayUtcDay: number;
  dateUtc: string;
  username: string;
  postId: string | null;
  streak: number;
  bestStreak: number;
  puzzle: DailyTriplet;
  progress: PlayerDailyProgress | null;
  community: DailyCommunityStats;
};

export type CompleteStageSubmission = {
  day: number;
  stageRotations: [number[], number[], number[]];
  stageMoves: [number, number, number];
};

export type CompleteApiResponse = {
  ok: true;
  day: number;
  totalMoves: number;
  totalPar: number;
  stars: number;
  streak: number;
  bestStreak: number;
  shareText: string;
  progress: PlayerDailyProgress;
  community: DailyCommunityStats;
};

export type ShareCommentResponse = {
  ok: true;
  alreadyShared: boolean;
  commentUrl: string | null;
  shareText: string;
};
