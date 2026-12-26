import {
  analyzeFen,
  bestMove,
  validateFen,
  type AnalyzeFenResult,
  type BestMoveResult,
  type ValidateFenResult,
} from "./engine.ts";

export const SERVER_NAME = "chesssolver-mcp";
export const SERVER_TITLE = "Chess Solver MCP";
export const SERVER_VERSION = "1.0.0";
export const SUPPORTED_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
export const DEFAULT_PROTOCOL_VERSION = "2025-03-26";

export const TOOLS = [
  {
    name: "analyze_fen",
    title: "Analyze Chess FEN",
    description:
      "Evaluate a chess position given in FEN notation. Returns centipawn or mate score (White and side-to-move POV), best move (SAN and UCI), principal variation (PV), and an interactive chesssolver.org board visualizer link.",
    inputSchema: {
      type: "object",
      properties: {
        fen: {
          type: "string",
          description:
            "Chess position in Forsyth-Edwards Notation (FEN), e.g. 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'.",
        },
        multiPv: {
          type: "integer",
          minimum: 1,
          maximum: 3,
          default: 1,
          description: "Number of top candidate lines (principal variations) to return (1-3).",
        },
        depth: {
          type: "integer",
          minimum: 1,
          maximum: 18,
          default: 14,
          description: "Target search depth hint (1-18). Cloud evaluations may return deeper results.",
        },
      },
      required: ["fen"],
      additionalProperties: false,
    },
    annotations: {
      title: "Analyze Chess FEN",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: "best_move",
    title: "Find Best Chess Move",
    description:
      "Find the recommended best legal chess move for a FEN position with evaluation, brief tactical explanation, optional runner-up alternative, and a chesssolver.org board link.",
    inputSchema: {
      type: "object",
      properties: {
        fen: {
          type: "string",
          description: "Chess position in FEN notation.",
        },
        depth: {
          type: "integer",
          minimum: 1,
          maximum: 18,
          default: 14,
          description: "Target search depth hint (1-18).",
        },
      },
      required: ["fen"],
      additionalProperties: false,
    },
    annotations: {
      title: "Find Best Chess Move",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: "validate_fen",
    title: "Validate Chess FEN",
    description:
      "Validate FEN syntax and chess legality. Returns normalized FEN, side to move, check/checkmate/stalemate/draw flags, castling rights, en passant square, legal move count, sample legal moves, and a chesssolver.org board link.",
    inputSchema: {
      type: "object",
      properties: {
        fen: {
          type: "string",
          description: "FEN string to validate.",
        },
      },
      required: ["fen"],
      additionalProperties: false,
    },
    annotations: {
      title: "Validate Chess FEN",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
] as const;

export function getWellKnownMcpJson() {
  return {
    mcpVersion: DEFAULT_PROTOCOL_VERSION,
    name: "org.chesssolver/chesssolver-mcp",
    title: SERVER_TITLE,
    description:
      "Analyze chess FEN positions, find best moves, and validate boards with chesssolver.org links.",
    version: SERVER_VERSION,
    homepage: "https://chesssolver.org",
    repository: "https://github.com/docdonald/chesssolver-mcp",
    endpoint: "https://chesssolver.org/mcp",
    transport: {
      type: "streamable-http",
      url: "https://chesssolver.org/mcp",
    },
    authentication: {
      type: "none",
    },
    tools: TOOLS.map((t) => ({
      name: t.name,
      description: t.description,
    })),
  };
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

function formatValidateText(r: ValidateFenResult): string {
  if (!r.valid) {
    return `Invalid FEN: ${r.error}\nOpen board editor: ${r.visualizerUrl}`;
  }
  const flags: string[] = [];
  if (r.isCheckmate) flags.push("checkmate");
  else if (r.isStalemate) flags.push("stalemate");
  else if (r.isDraw) flags.push("draw");
  if (r.inCheck) flags.push("in check");

  return [
    `Valid FEN (${r.sideToMove} to move${flags.length ? `, ${flags.join(", ")}` : ""})`,
    `Normalized FEN: ${r.normalizedFen}`,
    `Legal moves: ${r.legalMovesCount}${r.sampleLegalMoves?.length ? ` (e.g. ${r.sampleLegalMoves.slice(0, 8).join(", ")})` : ""}`,
    `Castling: ${r.castlingRights?.raw ?? "-"} | En passant: ${r.enPassant ?? "-"} | Move #${r.fullmoveNumber}`,
    `Visualize on Chess Solver: ${r.visualizerUrl}`,
  ].join("\n");
}

function formatAnalyzeText(r: AnalyzeFenResult): string {
  if (r.status !== "active" || !r.bestMoveSan || !r.score) {
    return [
      `Position status: ${r.status} (${r.sideToMove} to move).`,
      `Visualize on Chess Solver: ${r.visualizerUrl}`,
    ].join("\n");
  }

  const lineSummaries = r.lines.map(
    (l) => `#${l.rank}: ${l.bestMoveSan} (${l.bestMoveUci}) | Eval ${l.score.formattedWhite} (White) / ${l.score.formattedSideToMove} (${r.sideToMove}) | PV: ${l.pvSan.join(" ")}`
  );

  return [
    `Best move: ${r.bestMoveSan} (${r.bestMoveUci}) | Eval: ${r.score.formattedWhite} (White POV) | Depth: ${r.depth} (${r.source})`,
    ...lineSummaries,
    `Visualize on Chess Solver: ${r.visualizerUrl}`,
  ].join("\n");
}

function formatBestMoveText(r: BestMoveResult): string {
  if (r.status !== "active" || !r.bestMoveSan || !r.score) {
    return [r.explanation, `Visualize on Chess Solver: ${r.visualizerUrl}`].join("\n");
  }

  const parts = [
    `Best move for ${r.sideToMove}: ${r.bestMoveSan} (${r.bestMoveUci})`,
    r.explanation,
    `PV: ${r.pvSan.join(" ")} (depth ${r.depth}, ${r.source})`,
  ];
  if (r.alternative) {
    parts.push(
      `Alternative: ${r.alternative.moveSan} (${r.alternative.moveUci}, ${r.alternative.score.formattedWhite} White POV)`
    );
  }
  parts.push(`Visualize on Chess Solver: ${r.visualizerUrl}`);
  return parts.join("\n");
}

async function callTool(name: string, args: Record<string, unknown>) {
  if (name === "validate_fen") {
    if (typeof args.fen !== "string") {
      return {
        isError: true,
        content: [{ type: "text", text: "Missing required string parameter: fen" }],
      };
    }
    const result = validateFen(args.fen);
    return {
      isError: false,
      content: [{ type: "text", text: formatValidateText(result) }],
      structuredContent: result,
    };
  }

  if (name === "analyze_fen") {
    if (typeof args.fen !== "string") {
      return {
        isError: true,
        content: [{ type: "text", text: "Missing required string parameter: fen" }],
      };
    }
    try {
      const result = await analyzeFen({
        fen: args.fen,
        multiPv: typeof args.multiPv === "number" ? args.multiPv : undefined,
        depth: typeof args.depth === "number" ? args.depth : undefined,
      });
      return {
        isError: false,
        content: [{ type: "text", text: formatAnalyzeText(result) }],
        structuredContent: result,
      };
    } catch (err) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Failed to analyze FEN: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
      };
    }
  }

  if (name === "best_move") {
    if (typeof args.fen !== "string") {
      return {
        isError: true,
        content: [{ type: "text", text: "Missing required string parameter: fen" }],
      };
    }
    try {
      const result = await bestMove({
        fen: args.fen,
        depth: typeof args.depth === "number" ? args.depth : undefined,
      });
      return {
        isError: false,
        content: [{ type: "text", text: formatBestMoveText(result) }],
        structuredContent: result,
      };
    } catch (err) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Failed to compute best move: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
      };
    }
  }

  return null;
}

export async function handleJsonRpcMessage(msg: JsonRpcRequest): Promise<JsonRpcResponse | null> {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return {
      jsonrpc: "2.0",
      id: msg && typeof msg === "object" && "id" in msg ? (msg.id ?? null) : null,
      error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" },
    };
  }

  const isNotification = msg.id === undefined;
  const id = msg.id ?? null;

  if (msg.method === "notifications/initialized" || msg.method === "notifications/cancelled") {
    return null;
  }

  if (msg.method === "initialize") {
    const requested =
      typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : DEFAULT_PROTOCOL_VERSION;
    const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
      ? requested
      : DEFAULT_PROTOCOL_VERSION;
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: {
          name: SERVER_NAME,
          title: SERVER_TITLE,
          version: SERVER_VERSION,
          websiteUrl: "https://chesssolver.org",
        },
        instructions:
          "Use validate_fen to verify a FEN string, analyze_fen for multi-PV evaluations and principal variations, and best_move for a single recommended move with a tactical explanation. Every response includes a chesssolver.org interactive board link.",
      },
    };
  }

  if (msg.method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }

  if (msg.method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  }

  if (msg.method === "tools/call") {
    const params = msg.params ?? {};
    const toolName = typeof params.name === "string" ? params.name : "";
    const toolArgs =
      params.arguments && typeof params.arguments === "object"
        ? (params.arguments as Record<string, unknown>)
        : {};
    const outcome = await callTool(toolName, toolArgs);
    if (!outcome) {
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32602, message: `Unknown tool: ${toolName}` },
      };
    }
    return { jsonrpc: "2.0", id, result: outcome };
  }

  if (isNotification) {
    return null;
  }

  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${msg.method}` },
  };
}
