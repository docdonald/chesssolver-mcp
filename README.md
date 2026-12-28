# Chess Solver MCP (`org.chesssolver/chesssolver-mcp`)

A lightweight, stateless **Streamable HTTP** [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) server for chess FEN validation, position evaluation, and best-move recommendations, built for [chesssolver.org](https://chesssolver.org).

- **Remote MCP Endpoint**: `https://chesssolver.org/mcp`
- **Setup Guide & Documentation**: [https://chesssolver.org/mcp-server](https://chesssolver.org/mcp-server)
- **Discovery Metadata**: `https://chesssolver.org/.well-known/mcp.json`
- **Authentication**: None required (public, read-only)
- **Interactive Board Visualizer**: Every tool response includes a direct `https://chesssolver.org/fen-solver#fen=...` link to inspect the position on an interactive Stockfish 19 NNUE board.

## Tools

| Tool | Description |
|---|---|
| `analyze_fen` | Evaluate a FEN position and return centipawn/mate scores (White & side-to-move POV), best move (SAN & UCI), principal variation (PV), and a `chesssolver.org` board link. Supports `multiPv` (1-3) and `depth` (1-18). |
| `best_move` | Recommend the best legal move for a FEN position with evaluation, brief tactical explanation, optional top alternative, and a `chesssolver.org` board link. |
| `validate_fen` | Validate FEN syntax and chess legality, returning normalized FEN, side to move, check/checkmate/stalemate/draw status, castling rights, en passant square, legal move count, sample legal moves, and a `chesssolver.org` board link. |

## Client Configuration

### Cursor

Add to `.cursor/mcp.json` (or `~/.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "chesssolver": {
      "url": "https://chesssolver.org/mcp"
    }
  }
}
```

### Claude Code

```bash
claude mcp add --transport http chesssolver https://chesssolver.org/mcp
```

### Claude Desktop (via `mcp-remote`)

Add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "chesssolver": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://chesssolver.org/mcp"]
    }
  }
}
```

### VS Code

Add to `.vscode/mcp.json`:

```json
{
  "servers": {
    "chesssolver": {
      "type": "http",
      "url": "https://chesssolver.org/mcp"
    }
  }
}
```

## Example Tool Calls

### `validate_fen`

```json
{
  "fen": "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3"
}
```

### `analyze_fen`

```json
{
  "fen": "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
  "multiPv": 2,
  "depth": 14
}
```

### `best_move`

```json
{
  "fen": "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
  "depth": 12
}
```

## How Analysis Works

1. **Fast Cloud Path**: Queries the public Lichess Cloud Evaluation API for instant deep evaluations on known openings and popular positions.
2. **Built-in Deterministic Fallback**: For custom, rare, or novel FEN positions not cached in the cloud, falls back to a built-in alpha-beta search engine with piece-square tables, MVV-LVA move ordering, quiescence search, and instant mate-in-1 detection — guaranteeing a valid legal move and evaluation within edge Worker CPU limits.

## Local Development & Self-Hosting

```bash
npm install
npm test
npm run dev
```

Deploy to Cloudflare Workers:

```bash
npm run deploy
```

## Links

- Website & Free Stockfish 19 NNUE Solver: [https://chesssolver.org](https://chesssolver.org)
- FEN Solver & Board Visualizer: [https://chesssolver.org/fen-solver](https://chesssolver.org/fen-solver)
- License: MIT
