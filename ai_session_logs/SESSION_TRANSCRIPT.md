# Verifiable AI Coding Agent Session Log & Steering History

- **Project**: Easy Rent Bali — Chatbot Expo (Track A: TypeScript + Two-Way MCP Integration)
- **Agent Environment**: Google Antigravity (IDE + Autonomous Coding Agent)
- **Session ID**: `d98ba35d-0860-4a50-9141-e4bf381049c3`
- **Date**: `2026-11-29`

---

## 1. Prompt Iterations & Candidate Steering Timeline

### Turn 1 — Assessment Intake & Track Selection
- **Candidate Prompt**: Submitted all 3 assessment PDFs (DISC, 60-question Aptitude IQ, and Easy Rent Bali Technical Assessment) asking for full assistance.
- **Agent Action**: Completed DISC (24 items) & IQ (60 items), then surfaced the mandatory single-track selection gate (`Pilihan A, B, or C`) for the Easy Rent Bali Technical Assessment.
- **Candidate Steering**:
  > `"buatin aku yang A aja pakai freamwork typescript"`
  Selected **Track A (Chatbot Expo with >= 2x MCP Integration)** using **TypeScript**.

### Turn 2 — Contract-First Architecture & Dual MCP Separation
- **Design Decision**: Rather than building simulated REST endpoints disguised as "MCP", the system was architected with:
  1. `@easy-rent-bali/shared` — Branded nominal TypeScript IDs (`VehicleId`, `BookingId`, `SessionId`) and strict Zod boundary schemas.
  2. **MCP A (`servers/mcp-fleet-catalog`)** — Dedicated read-only `McpServer` over `StdioServerTransport` exposing `search_vehicles`, `get_vehicle_details`, `check_availability`, `get_rental_policies`, and MCP resources (`fleet://bali/catalog`, `fleet://bali/hubs`).
  3. **MCP B (`servers/mcp-booking-ledger`)** — Dedicated mutating/persisting `McpServer` over `StdioServerTransport` with atomic temp-file + `rename` persistence to `data/bookings.json`, `Idempotency-Key` deduplication, and overlapping booking conflict checks (`409 Conflict`).
  4. **MCP Gateway (`servers/mcp-gateway`)** — Express API + `@modelcontextprotocol/sdk` `Client` pool connecting both MCP stdio processes, recording per-call JSON-RPC traces, and supporting Gemini / Ollama / OpenAI / Built-in Deterministic Two-Way Planner so the app works even with zero external API keys.
  5. **Expo Mobile & Web Client (`apps/mobile`)** — Built with 3 functional screens (`Concierge`, `Ledger & Fleet`, `MCP Hub`), explicit 4 UI states (loading, empty, error+retry, success), LAN host auto-detection for Expo Go QR codes, and collapsible JSON-RPC trace badges inside every chat turn.

### Turn 3 — Bugs Detected & Steered During Verification

#### Steering Instance #1: Regex Boundary Bug in Customer Name Extraction
- **Failure Observed**: During the initial run of `servers/mcp-gateway/src/__tests__/mcp-two-way.test.ts` on prompt:
  `"Carikan MPV di Kuta di bawah 500rb untuk 3 hari lalu booking atas nama Budi Santoso"`
  The test failed with:
  `AssertionError: Expected 'Budi Santoso', Actual 'Tamu Bali'`
- **Root Cause Diagnosis**:
  1. `parseCustomerName` originally placed `$` inside `(?=\s+(?:...|...|$|\d))`, requiring whitespace before end-of-string.
  2. Even after moving `$` outside `\s+`, the alternation `a\.?n\.?` lacked a leading word boundary `\b`, so it matched `"an MPV"` inside `"Carikan MPV"` (`"Carik[an] MPV"`), captured `"MPV"`, hit the forbidden-word filter, and aborted before reaching `"atas nama Budi Santoso"`.
- **Fix Applied (`servers/mcp-gateway/src/llm-orchestrator.ts`)**:
  Added `\b` word boundaries before all prefix triggers (`/\b(?:atas\s+nama|a\.?n\.?|for\s+customer|nama)\s+...`) and verified via Node check + full `mcp-two-way.test.ts` re-run (passed 1/1).

#### Steering Instance #2: PowerShell Command Chaining & Concurrent Windows `npm install` Contention
- **Failure Observed**: Running `npm run build && npm test` in Windows PowerShell 5.1 threw `ParserError: The token '&&' is not a valid statement separator`, and running root + Expo `npm install` concurrently caused Windows npm-cache lock contention.
- **Steering Applied**: Switched shell orchestration to sequential PowerShell status checks (`npm run build; if ($LASTEXITCODE -eq 0) { npm test }`) and isolated root workspace install from `apps/mobile` install so Metro bundler dependencies remain uncorrupted.

---

## 2. Exporting the Raw Antigravity JSONL Session Transcript

Antigravity records the complete raw session log for this conversation in JSONL format. Run [`export_transcript.ps1`](./export_transcript.ps1) to copy the verifiable raw JSONL log into this folder before zipping or pushing to a public repository.
