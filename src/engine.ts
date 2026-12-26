import { Chess, type Move, type PieceSymbol } from "chess.js";

export const SITE_ORIGIN = "https://chesssolver.org";
export const FEN_SOLVER_BASE = "https://chesssolver.org/fen-solver";

export function buildVisualizerUrl(fen: string): string {
  return `${FEN_SOLVER_BASE}#fen=${encodeURIComponent(fen)}`;
}

export interface ValidateFenResult {
  valid: boolean;
  normalizedFen?: string;
  inputFen?: string;
  error?: string;
  sideToMove?: "white" | "black";
  inCheck?: boolean;
  isCheckmate?: boolean;
  isStalemate?: boolean;
  isDraw?: boolean;
  isInsufficientMaterial?: boolean;
  isThreefoldRepetition?: boolean;
  legalMovesCount?: number;
  sampleLegalMoves?: string[];
  castlingRights?: {
    raw: string;
    whiteKingside: boolean;
    whiteQueenside: boolean;
    blackKingside: boolean;
    blackQueenside: boolean;
  };
  enPassant?: string | null;
  halfmoveClock?: number;
  fullmoveNumber?: number;
  visualizerUrl: string;
}

export interface EvalScore {
  type: "cp" | "mate";
  /** Score from White's perspective (positive favors White) */
  white: number;
  /** Score from the side-to-move's perspective (positive favors side to move) */
  sideToMove: number;
  /** Formatted White-POV string such as "+0.35", "-1.20", "+M1", "-M3" */
  formattedWhite: string;
  /** Formatted side-to-move string */
  formattedSideToMove: string;
}

export interface AnalysisLine {
  rank: number;
  bestMoveSan: string;
  bestMoveUci: string;
  score: EvalScore;
  pvSan: string[];
  pvUci: string[];
}

export interface AnalyzeFenResult {
  fen: string;
  sideToMove: "white" | "black";
  status: "active" | "checkmate" | "stalemate" | "draw";
  source: "lichess-cloud" | "builtin-search" | "terminal";
  depth: number;
  requestedDepth: number;
  multiPv: number;
  knodes?: number;
  nodes?: number;
  bestMoveSan: string | null;
  bestMoveUci: string | null;
  score: EvalScore | null;
  lines: AnalysisLine[];
  visualizerUrl: string;
}

export interface BestMoveResult {
  fen: string;
  sideToMove: "white" | "black";
  status: "active" | "checkmate" | "stalemate" | "draw";
  source: "lichess-cloud" | "builtin-search" | "terminal";
  depth: number;
  bestMoveSan: string | null;
  bestMoveUci: string | null;
  score: EvalScore | null;
  explanation: string;
  pvSan: string[];
  alternative?: {
    moveSan: string;
    moveUci: string;
    score: EvalScore;
  };
  visualizerUrl: string;
}

export function validateFen(fenInput: string): ValidateFenResult {
  const trimmed = (fenInput ?? "").trim();
  if (!trimmed) {
    return {
      valid: false,
      inputFen: fenInput,
      error: "FEN string is required and cannot be empty.",
      visualizerUrl: FEN_SOLVER_BASE,
    };
  }

  let chess: Chess;
  try {
    chess = new Chess(trimmed);
  } catch (err) {
    return {
      valid: false,
      inputFen: trimmed,
      error: err instanceof Error ? err.message : String(err),
      visualizerUrl: FEN_SOLVER_BASE,
    };
  }

  const normalizedFen = chess.fen();
  const parts = normalizedFen.split(" ");
  const castlingRaw = parts[2] || "-";
  const epRaw = parts[3] || "-";
  const halfmoveClock = Number.parseInt(parts[4] || "0", 10) || 0;
  const fullmoveNumber = Number.parseInt(parts[5] || "1", 10) || 1;
  const legalMoves = chess.moves();

  return {
    valid: true,
    normalizedFen,
    sideToMove: chess.turn() === "w" ? "white" : "black",
    inCheck: chess.inCheck(),
    isCheckmate: chess.isCheckmate(),
    isStalemate: chess.isStalemate(),
    isDraw: chess.isDraw(),
    isInsufficientMaterial: chess.isInsufficientMaterial(),
    isThreefoldRepetition: chess.isThreefoldRepetition(),
    legalMovesCount: legalMoves.length,
    sampleLegalMoves: legalMoves.slice(0, 20),
    castlingRights: {
      raw: castlingRaw,
      whiteKingside: castlingRaw.includes("K"),
      whiteQueenside: castlingRaw.includes("Q"),
      blackKingside: castlingRaw.includes("k"),
      blackQueenside: castlingRaw.includes("q"),
    },
    enPassant: epRaw === "-" ? null : epRaw,
    halfmoveClock,
    fullmoveNumber,
    visualizerUrl: buildVisualizerUrl(normalizedFen),
  };
}

function formatEval(type: "cp" | "mate", value: number): string {
  if (type === "mate") {
    if (value > 0) return `+M${value}`;
    if (value < 0) return `-M${Math.abs(value)}`;
    return "M0";
  }
  const pawns = value / 100;
  const sign = pawns > 0 ? "+" : "";
  return `${sign}${pawns.toFixed(2)}`;
}

function makeScoreFromWhite(type: "cp" | "mate", whiteValue: number, turn: "w" | "b"): EvalScore {
  const stmValue = turn === "w" ? whiteValue : -whiteValue;
  return {
    type,
    white: whiteValue,
    sideToMove: stmValue,
    formattedWhite: formatEval(type, whiteValue),
    formattedSideToMove: formatEval(type, stmValue),
  };
}

function moveToUci(m: Move): string {
  return `${m.from}${m.to}${m.promotion ?? ""}`;
}

function uciListToSan(fen: string, uciMoves: string[]): { pvSan: string[]; pvUci: string[] } {
  const sim = new Chess(fen);
  const pvSan: string[] = [];
  const pvUci: string[] = [];
  for (const raw of uciMoves) {
    if (!raw || raw.length < 4) break;
    const from = raw.slice(0, 2);
    const to = raw.slice(2, 4);
    const promotion = raw.length > 4 ? (raw[4] as PieceSymbol) : undefined;
    try {
      const played = sim.move({ from, to, promotion });
      if (!played) break;
      pvSan.push(played.san);
      pvUci.push(moveToUci(played));
    } catch {
      break;
    }
  }
  return { pvSan, pvUci };
}

interface LichessCloudResponse {
  fen?: string;
  knodes?: number;
  depth?: number;
  pvs?: Array<{
    moves?: string;
    cp?: number;
    mate?: number;
  }>;
}

async function fetchLichessCloudEval(
  fen: string,
  turn: "w" | "b",
  multiPv: number,
  timeoutMs = 2200
): Promise<{ depth: number; knodes?: number; lines: AnalysisLine[] } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=${multiPv}`;
    const resp = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "chesssolver-mcp/1.0.0 (+https://chesssolver.org)",
      },
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as LichessCloudResponse;
    if (!data || !Array.isArray(data.pvs) || data.pvs.length === 0) return null;

    const lines: AnalysisLine[] = [];
    for (let i = 0; i < data.pvs.length && lines.length < multiPv; i++) {
      const pv = data.pvs[i];
      const uciTokens = (pv.moves ?? "").trim().split(/\s+/).filter(Boolean);
      if (uciTokens.length === 0) continue;
      const { pvSan, pvUci } = uciListToSan(fen, uciTokens.slice(0, 12));
      if (pvSan.length === 0) continue;

      let score: EvalScore;
      if (typeof pv.mate === "number") {
        score = makeScoreFromWhite("mate", pv.mate, turn);
      } else {
        score = makeScoreFromWhite("cp", Math.round(pv.cp ?? 0), turn);
      }

      lines.push({
        rank: lines.length + 1,
        bestMoveSan: pvSan[0],
        bestMoveUci: pvUci[0],
        score,
        pvSan,
        pvUci,
      });
    }

    if (lines.length === 0) return null;
    return {
      depth: typeof data.depth === "number" ? data.depth : 20,
      knodes: typeof data.knodes === "number" ? data.knodes : undefined,
      lines,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ---- Built-in Deterministic Alpha-Beta Fallback Engine ----
// Piece values (centipawns) and simplified piece-square tables (from White's perspective, index 0 = a8 .. 63 = h1)

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

const PST_PAWN = [
   0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
   5,  5, 10, 25, 25, 10,  5,  5,
   0,  0,  0, 20, 20,  0,  0,  0,
   5, -5,-10,  0,  0,-10, -5,  5,
   5, 10, 10,-20,-20, 10, 10,  5,
   0,  0,  0,  0,  0,  0,  0,  0,
];

const PST_KNIGHT = [
 -50,-40,-30,-30,-30,-30,-40,-50,
 -40,-20,  0,  0,  0,  0,-20,-40,
 -30,  0, 10, 15, 15, 10,  0,-30,
 -30,  5, 15, 20, 20, 15,  5,-30,
 -30,  0, 15, 20, 20, 15,  0,-30,
 -30,  5, 10, 15, 15, 10,  5,-30,
 -40,-20,  0,  5,  5,  0,-20,-40,
 -50,-40,-30,-30,-30,-30,-40,-50,
];

const PST_BISHOP = [
 -20,-10,-10,-10,-10,-10,-10,-20,
 -10,  0,  0,  0,  0,  0,  0,-10,
 -10,  0,  5, 10, 10,  5,  0,-10,
 -10,  5,  5, 10, 10,  5,  5,-10,
 -10,  0, 10, 10, 10, 10,  0,-10,
 -10, 10, 10, 10, 10, 10, 10,-10,
 -10,  5,  0,  0,  0,  0,  5,-10,
 -20,-10,-10,-10,-10,-10,-10,-20,
];

const PST_ROOK = [
   0,  0,  0,  0,  0,  0,  0,  0,
   5, 10, 10, 10, 10, 10, 10,  5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
   0,  0,  0,  5,  5,  0,  0,  0,
];

const PST_QUEEN = [
 -20,-10,-10, -5, -5,-10,-10,-20,
 -10,  0,  0,  0,  0,  0,  0,-10,
 -10,  0,  5,  5,  5,  5,  0,-10,
  -5,  0,  5,  5,  5,  5,  0, -5,
   0,  0,  5,  5,  5,  5,  0, -5,
 -10,  5,  5,  5,  5,  5,  0,-10,
 -10,  0,  5,  0,  0,  0,  0,-10,
 -20,-10,-10, -5, -5,-10,-10,-20,
];

const PST_KING = [
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -20,-30,-30,-40,-40,-30,-30,-20,
 -10,-20,-20,-20,-20,-20,-20,-10,
  20, 20,  0,  0,  0,  0, 20, 20,
  20, 30, 10,  0,  0, 10, 30, 20,
];

const PST_MAP: Record<PieceSymbol, number[]> = {
  p: PST_PAWN,
  n: PST_KNIGHT,
  b: PST_BISHOP,
  r: PST_ROOK,
  q: PST_QUEEN,
  k: PST_KING,
};

const MATE_SCORE = 100000;
const MATE_THRESHOLD = 90000;

function evaluateWhite(chess: Chess): number {
  const board = chess.board();
  let score = 0;
  for (let r = 0; r < 8; r++) {
    const row = board[r];
    for (let c = 0; c < 8; c++) {
      const sq = row[c];
      if (!sq) continue;
      const base = PIECE_VALUES[sq.type];
      const idx = sq.color === "w" ? r * 8 + c : (7 - r) * 8 + c;
      const bonus = PST_MAP[sq.type][idx];
      if (sq.color === "w") {
        score += base + bonus;
      } else {
        score -= base + bonus;
      }
    }
  }
  return score;
}

function orderMoves(moves: Move[]): Move[] {
  return moves.sort((a, b) => scoreMoveForOrdering(b) - scoreMoveForOrdering(a));
}

function scoreMoveForOrdering(m: Move): number {
  let s = 0;
  if (m.promotion) s += PIECE_VALUES[m.promotion] * 10;
  if (m.captured) s += PIECE_VALUES[m.captured] * 10 - PIECE_VALUES[m.piece];
  if (m.san.includes("#")) s += 50000;
  else if (m.san.includes("+")) s += 60;
  if (m.flags.includes("k") || m.flags.includes("q")) s += 40;
  return s;
}

interface SearchState {
  nodes: number;
  maxNodes: number;
  deadlineMs: number;
  aborted: boolean;
}

function quiescence(
  chess: Chess,
  alpha: number,
  beta: number,
  colorSign: number,
  qPly: number,
  state: SearchState
): number {
  state.nodes++;
  if ((state.nodes & 255) === 0 && (state.nodes >= state.maxNodes || Date.now() >= state.deadlineMs)) {
    state.aborted = true;
    return colorSign * evaluateWhite(chess);
  }

  const standPat = colorSign * evaluateWhite(chess);
  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;
  if (qPly >= 3) return alpha;

  const tactical = chess
    .moves({ verbose: true })
    .filter((m) => m.captured !== undefined || m.promotion !== undefined);
  if (tactical.length === 0) return alpha;
  orderMoves(tactical);

  for (const m of tactical) {
    chess.move(m);
    const score = -quiescence(chess, -beta, -alpha, -colorSign, qPly + 1, state);
    chess.undo();
    if (state.aborted) return alpha;
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function negamax(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  colorSign: number,
  ply: number,
  state: SearchState
): { score: number; pv: Move[] } {
  state.nodes++;
  if ((state.nodes & 255) === 0 && (state.nodes >= state.maxNodes || Date.now() >= state.deadlineMs)) {
    state.aborted = true;
    return { score: colorSign * evaluateWhite(chess), pv: [] };
  }

  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) {
    if (chess.inCheck()) {
      return { score: -MATE_SCORE + ply, pv: [] };
    }
    return { score: 0, pv: [] };
  }

  if (chess.isDraw()) {
    return { score: 0, pv: [] };
  }

  if (depth <= 0) {
    return { score: quiescence(chess, alpha, beta, colorSign, 0, state), pv: [] };
  }

  orderMoves(moves);
  let bestScore = -Infinity;
  let bestPv: Move[] = [];

  for (const m of moves) {
    chess.move(m);
    const child = negamax(chess, depth - 1, -beta, -alpha, -colorSign, ply + 1, state);
    chess.undo();
    if (state.aborted) {
      return { score: bestScore === -Infinity ? alpha : bestScore, pv: bestPv };
    }

    const score = -child.score;
    if (score > bestScore) {
      bestScore = score;
      bestPv = [m, ...child.pv];
    }
    if (score > alpha) {
      alpha = score;
    }
    if (alpha >= beta) {
      break;
    }
  }

  return { score: bestScore, pv: bestPv };
}

function scoreFromNegamax(stmScore: number, turn: "w" | "b"): EvalScore {
  const whiteScore = turn === "w" ? stmScore : -stmScore;
  if (Math.abs(whiteScore) >= MATE_THRESHOLD) {
    const pliesToMate = Math.max(1, MATE_SCORE - Math.abs(whiteScore));
    const movesToMate = Math.ceil(pliesToMate / 2);
    const signedMate = whiteScore > 0 ? movesToMate : -movesToMate;
    return makeScoreFromWhite("mate", signedMate, turn);
  }
  return makeScoreFromWhite("cp", Math.round(whiteScore), turn);
}

function builtinSearch(
  chess: Chess,
  requestedDepth: number,
  multiPv: number
): { depth: number; nodes: number; lines: AnalysisLine[] } {
  const turn = chess.turn();
  const colorSign = turn === "w" ? 1 : -1;
  const rootMoves = orderMoves(chess.moves({ verbose: true }));
  const targetDepth = Math.max(1, Math.min(requestedDepth, 3));
  const state: SearchState = {
    nodes: 0,
    maxNodes: 10000,
    deadlineMs: Date.now() + 140,
    aborted: false,
  };

  let completedDepth = 1;
  let ranked: Array<{ move: Move; score: number; pv: Move[] }> = [];

  for (let d = 1; d <= targetDepth; d++) {
    const currentRanked: Array<{ move: Move; score: number; pv: Move[] }> = [];
    for (const m of rootMoves) {
      chess.move(m);
      let score: number;
      let pv: Move[];
      if (chess.isCheckmate()) {
        score = MATE_SCORE - 1;
        pv = [m];
      } else if (chess.isDraw() || chess.isStalemate()) {
        score = 0;
        pv = [m];
      } else {
        const res = negamax(chess, d - 1, -MATE_SCORE, MATE_SCORE, -colorSign, 1, state);
        score = -res.score;
        pv = [m, ...res.pv];
      }
      chess.undo();
      if (state.aborted && d > 1) break;
      currentRanked.push({ move: m, score, pv });
    }

    if (currentRanked.length === rootMoves.length || d === 1) {
      currentRanked.sort((a, b) => b.score - a.score);
      ranked = currentRanked;
      completedDepth = d;
      // Put best moves first for next iteration
      const bestOrder = new Map(ranked.map((r, i) => [moveToUci(r.move), i]));
      rootMoves.sort((a, b) => (bestOrder.get(moveToUci(a)) ?? 999) - (bestOrder.get(moveToUci(b)) ?? 999));
      if (ranked[0] && ranked[0].score >= MATE_SCORE - 2) {
        break; // Forced mate-in-1 found
      }
    }
    if (state.aborted) break;
  }

  const lines: AnalysisLine[] = ranked.slice(0, multiPv).map((entry, idx) => ({
    rank: idx + 1,
    bestMoveSan: entry.move.san,
    bestMoveUci: moveToUci(entry.move),
    score: scoreFromNegamax(entry.score, turn),
    pvSan: entry.pv.map((pm) => pm.san),
    pvUci: entry.pv.map((pm) => moveToUci(pm)),
  }));

  return { depth: completedDepth, nodes: state.nodes, lines };
}

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: "pawn",
  n: "knight",
  b: "bishop",
  r: "rook",
  q: "queen",
  k: "king",
};

function explainMove(chess: Chess, bestMoveUci: string, score: EvalScore): string {
  const from = bestMoveUci.slice(0, 2);
  const to = bestMoveUci.slice(2, 4);
  const promotion = bestMoveUci.length > 4 ? (bestMoveUci[4] as PieceSymbol) : undefined;
  const sim = new Chess(chess.fen());
  const moved = sim.move({ from, to, promotion });
  if (!moved) {
    return `Recommended move ${bestMoveUci} (${score.formattedSideToMove} for side to move).`;
  }

  const reasons: string[] = [];
  if (sim.isCheckmate()) {
    return `${moved.san} delivers immediate checkmate.`;
  }
  if (score.type === "mate" && score.sideToMove > 0) {
    reasons.push(`forces checkmate in ${score.sideToMove}`);
  }
  if (moved.promotion) {
    reasons.push(`promotes the pawn to a ${PIECE_NAMES[moved.promotion]} on ${moved.to}`);
  }
  if (moved.captured) {
    const capName = PIECE_NAMES[moved.captured];
    reasons.push(`captures the ${capName} on ${moved.to}`);
  }
  if (moved.flags.includes("k")) {
    reasons.push("castles kingside to safeguard the king and activate the rook");
  } else if (moved.flags.includes("q")) {
    reasons.push("castles queenside to secure king safety and centralize the rook");
  }
  if (sim.inCheck()) {
    reasons.push("gives check");
  }

  if (reasons.length === 0) {
    const pieceName = PIECE_NAMES[moved.piece];
    const centerSquares = new Set(["d4", "e4", "d5", "e5", "c4", "f4", "c5", "f5"]);
    if (centerSquares.has(moved.to)) {
      reasons.push(`improves central control with the ${pieceName} to ${moved.to}`);
    } else if (moved.piece === "n" || moved.piece === "b") {
      reasons.push(`develops/repositions the ${pieceName} to an active square (${moved.to})`);
    } else {
      reasons.push(`improves piece coordination by playing ${pieceName} to ${moved.to}`);
    }
  }

  const evalNote =
    score.type === "mate"
      ? `Evaluation: ${score.formattedWhite} (White POV).`
      : `Evaluation: ${score.formattedWhite} (White POV, ${score.formattedSideToMove} for ${chess.turn() === "w" ? "White" : "Black"}).`;

  return `${moved.san} ${reasons.join(" and ")}. ${evalNote}`;
}

export async function analyzeFen(input: {
  fen: string;
  multiPv?: number;
  depth?: number;
  skipCloud?: boolean;
}): Promise<AnalyzeFenResult> {
  const trimmed = (input.fen ?? "").trim();
  if (!trimmed) {
    throw new Error("FEN string is required.");
  }

  const chess = new Chess(trimmed);
  const normalizedFen = chess.fen();
  const sideToMove = chess.turn() === "w" ? "white" : "black";
  const visualizerUrl = buildVisualizerUrl(normalizedFen);
  const multiPv = Math.max(1, Math.min(3, Math.floor(input.multiPv ?? 1)));
  const requestedDepth = Math.max(1, Math.min(18, Math.floor(input.depth ?? 14)));

  if (chess.isCheckmate()) {
    const whiteMate = chess.turn() === "w" ? -0 : 0;
    return {
      fen: normalizedFen,
      sideToMove,
      status: "checkmate",
      source: "terminal",
      depth: 0,
      requestedDepth,
      multiPv,
      bestMoveSan: null,
      bestMoveUci: null,
      score: makeScoreFromWhite("mate", whiteMate, chess.turn()),
      lines: [],
      visualizerUrl,
    };
  }
  if (chess.isStalemate() || chess.isDraw()) {
    return {
      fen: normalizedFen,
      sideToMove,
      status: chess.isStalemate() ? "stalemate" : "draw",
      source: "terminal",
      depth: 0,
      requestedDepth,
      multiPv,
      bestMoveSan: null,
      bestMoveUci: null,
      score: makeScoreFromWhite("cp", 0, chess.turn()),
      lines: [],
      visualizerUrl,
    };
  }

  if (!input.skipCloud) {
    const cloud = await fetchLichessCloudEval(normalizedFen, chess.turn(), multiPv);
    if (cloud && cloud.lines.length > 0) {
      return {
        fen: normalizedFen,
        sideToMove,
        status: "active",
        source: "lichess-cloud",
        depth: cloud.depth,
        requestedDepth,
        multiPv,
        knodes: cloud.knodes,
        bestMoveSan: cloud.lines[0].bestMoveSan,
        bestMoveUci: cloud.lines[0].bestMoveUci,
        score: cloud.lines[0].score,
        lines: cloud.lines,
        visualizerUrl,
      };
    }
  }

  const fallback = builtinSearch(chess, requestedDepth, multiPv);
  return {
    fen: normalizedFen,
    sideToMove,
    status: "active",
    source: "builtin-search",
    depth: fallback.depth,
    requestedDepth,
    multiPv,
    nodes: fallback.nodes,
    bestMoveSan: fallback.lines[0]?.bestMoveSan ?? null,
    bestMoveUci: fallback.lines[0]?.bestMoveUci ?? null,
    score: fallback.lines[0]?.score ?? null,
    lines: fallback.lines,
    visualizerUrl,
  };
}

export async function bestMove(input: {
  fen: string;
  depth?: number;
  skipCloud?: boolean;
}): Promise<BestMoveResult> {
  const analysis = await analyzeFen({
    fen: input.fen,
    depth: input.depth ?? 14,
    multiPv: 2,
    skipCloud: input.skipCloud,
  });

  if (analysis.status !== "active" || !analysis.bestMoveSan || !analysis.bestMoveUci || !analysis.score) {
    const terminalMsg =
      analysis.status === "checkmate"
        ? `Position is already checkmate (${analysis.sideToMove} has no legal moves).`
        : `Position is a ${analysis.status}; no best move available.`;
    return {
      fen: analysis.fen,
      sideToMove: analysis.sideToMove,
      status: analysis.status,
      source: analysis.source,
      depth: analysis.depth,
      bestMoveSan: null,
      bestMoveUci: null,
      score: analysis.score,
      explanation: terminalMsg,
      pvSan: [],
      visualizerUrl: analysis.visualizerUrl,
    };
  }

  const chess = new Chess(analysis.fen);
  const explanation = explainMove(chess, analysis.bestMoveUci, analysis.score);
  const second = analysis.lines[1];

  return {
    fen: analysis.fen,
    sideToMove: analysis.sideToMove,
    status: analysis.status,
    source: analysis.source,
    depth: analysis.depth,
    bestMoveSan: analysis.bestMoveSan,
    bestMoveUci: analysis.bestMoveUci,
    score: analysis.score,
    explanation,
    pvSan: analysis.lines[0]?.pvSan ?? [analysis.bestMoveSan],
    alternative: second
      ? {
          moveSan: second.bestMoveSan,
          moveUci: second.bestMoveUci,
          score: second.score,
        }
      : undefined,
    visualizerUrl: analysis.visualizerUrl,
  };
}
