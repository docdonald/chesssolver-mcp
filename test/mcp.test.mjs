import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.ts";

const BASE = "https://chesssolver.org";

async function req(path, init = {}) {
  return worker.fetch(new Request(BASE + path, init));
}

async function rpc(method, params, id = 1) {
  const res = await req("/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
  const json = res.status === 202 ? null : await res.json();
  return { status: res.status, headers: res.headers, json };
}

test("GET /.well-known/mcp.json returns valid discovery metadata", async () => {
  const res = await req("/.well-known/mcp.json");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.name, "org.chesssolver/chesssolver-mcp");
  assert.equal(body.endpoint, "https://chesssolver.org/mcp");
  assert.equal(body.transport.type, "streamable-http");
  assert.equal(body.tools.length, 3);
});

test("GET /health and OPTIONS /mcp and GET /mcp behave per spec", async () => {
  const health = await req("/health");
  assert.equal(health.status, 200);
  const hJson = await health.json();
  assert.equal(hJson.ok, true);

  const opt = await req("/mcp", { method: "OPTIONS" });
  assert.equal(opt.status, 204);
  assert.equal(opt.headers.get("access-control-allow-origin"), "*");

  const getMcp = await req("/mcp", { method: "GET" });
  assert.equal(getMcp.status, 405);
});

test("POST /mcp initialize, notifications/initialized, ping, and tools/list", async () => {
  const init = await rpc("initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "test-client", version: "0.1.0" },
  });
  assert.equal(init.status, 200);
  assert.equal(init.json.result.protocolVersion, "2025-03-26");
  assert.equal(init.json.result.serverInfo.name, "chesssolver-mcp");

  const notif = await req("/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
  });
  assert.equal(notif.status, 202);

  const ping = await rpc("ping", {}, 2);
  assert.equal(ping.status, 200);
  assert.deepEqual(ping.json.result, {});

  const list = await rpc("tools/list", {}, 3);
  assert.equal(list.status, 200);
  const names = list.json.result.tools.map((t) => t.name);
  assert.deepEqual(names, ["analyze_fen", "best_move", "validate_fen"]);
});

test("validate_fen on starting position, midgame FEN, and invalid FEN", async () => {
  const startFen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const r1 = await rpc("tools/call", { name: "validate_fen", arguments: { fen: startFen } }, 10);
  assert.equal(r1.json.result.isError, false);
  const sc1 = r1.json.result.structuredContent;
  assert.equal(sc1.valid, true);
  assert.equal(sc1.sideToMove, "white");
  assert.equal(sc1.legalMovesCount, 20);
  assert.equal(sc1.visualizerUrl, "https://chesssolver.org/fen-solver#fen=" + encodeURIComponent(startFen));

  const midFen = "r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 4 7";
  const r2 = await rpc("tools/call", { name: "validate_fen", arguments: { fen: midFen } }, 11);
  const sc2 = r2.json.result.structuredContent;
  assert.equal(sc2.valid, true);
  assert.equal(sc2.fullmoveNumber, 7);
  assert.ok(sc2.legalMovesCount > 25);

  const badFen = "8/8/8/8/8/8/8/8 w - - 0 1";
  const r3 = await rpc("tools/call", { name: "validate_fen", arguments: { fen: badFen } }, 12);
  const sc3 = r3.json.result.structuredContent;
  assert.equal(sc3.valid, false);
  assert.ok(sc3.error.length > 0);
});

test("analyze_fen on known opening FEN (Lichess Cloud fast-path) and rare custom tactical FEN (fallback)", async () => {
  // Known opening: 1. e4 e5 2. Nf3 Nc6
  const openingFen = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3";
  const r1 = await rpc(
    "tools/call",
    { name: "analyze_fen", arguments: { fen: openingFen, multiPv: 2, depth: 14 } },
    20
  );
  assert.equal(r1.json.result.isError, false);
  const sc1 = r1.json.result.structuredContent;
  assert.equal(sc1.status, "active");
  assert.ok(sc1.bestMoveSan && sc1.bestMoveUci);
  assert.ok(sc1.lines.length >= 1);
  assert.ok(sc1.visualizerUrl.startsWith("https://chesssolver.org/fen-solver#fen="));
  console.log("  [opening analyze_fen]", sc1.source, "depth=" + sc1.depth, "best=" + sc1.bestMoveSan, "eval=" + sc1.score.formattedWhite);

  // Rare custom tactical FEN (not in Lichess Cloud): White rook mates on d8
  const rareFen = "6k1/5ppp/8/2n1p3/4P3/2N5/5PPP/3R2K1 w - - 17 42";
  const r2 = await rpc(
    "tools/call",
    { name: "analyze_fen", arguments: { fen: rareFen, multiPv: 2, depth: 10 } },
    21
  );
  assert.equal(r2.json.result.isError, false);
  const sc2 = r2.json.result.structuredContent;
  assert.equal(sc2.status, "active");
  assert.equal(sc2.source, "builtin-search");
  assert.equal(sc2.bestMoveSan, "Rd8#");
  assert.equal(sc2.score.type, "mate");
  assert.equal(sc2.score.white, 1);
  console.log("  [rare tactical analyze_fen]", sc2.source, "depth=" + sc2.depth, "best=" + sc2.bestMoveSan, "eval=" + sc2.score.formattedWhite);
});

test("best_move finds forced mate-in-1 and winning tactical capture with valid visualizer URL", async () => {
  const mateIn1Fen = "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1";
  const r1 = await rpc("tools/call", { name: "best_move", arguments: { fen: mateIn1Fen, depth: 12 } }, 30);
  assert.equal(r1.json.result.isError, false);
  const sc1 = r1.json.result.structuredContent;
  assert.equal(sc1.bestMoveSan, "Rd8#");
  assert.equal(sc1.bestMoveUci, "d1d8");
  assert.match(sc1.explanation, /checkmate/i);
  assert.equal(sc1.visualizerUrl, "https://chesssolver.org/fen-solver#fen=" + encodeURIComponent(mateIn1Fen));
  console.log("  [mate-in-1 best_move]", sc1.bestMoveSan, "-", sc1.explanation);

  // Free queen capture on d5
  const captureFen = "4k3/8/8/3q4/8/8/8/3R2K1 w - - 0 1";
  const r2 = await rpc("tools/call", { name: "best_move", arguments: { fen: captureFen, depth: 8 } }, 31);
  assert.equal(r2.json.result.isError, false);
  const sc2 = r2.json.result.structuredContent;
  assert.equal(sc2.bestMoveSan, "Rxd5");
  assert.equal(sc2.bestMoveUci, "d1d5");
  assert.match(sc2.explanation, /captures the queen/i);
  console.log("  [capture best_move]", sc2.bestMoveSan, "-", sc2.explanation);
});
