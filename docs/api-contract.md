# API Contract: Easy Rent Bali MCP Gateway

## 1. Endpoints Overview

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Public | Returns gateway status, active LLM mode, and live MCP A & MCP B connection health. |
| `POST` | `/api/v1/chat` | Public | Processes a user message, orchestrating two-way tool calls (`MCP A` query + `MCP B` persist) and returning structured cards + JSON-RPC traces. |
| `GET` | `/api/v1/vehicles` | Public | Directly invokes MCP A (`search_vehicles`) to inspect fleet catalog. |
| `GET` | `/api/v1/bookings` | Public | Directly invokes MCP B (`list_bookings`) to verify persisted reservations. |
| `POST` | `/api/v1/bookings` | Public | Creates a reservation via MCP B (`create_booking`) with `Idempotency-Key` header support. |
| `PATCH` | `/api/v1/bookings/:id` | Public | Updates add-ons, days, or hub on an existing booking via MCP B (`update_booking`). |
| `DELETE` | `/api/v1/bookings/:id` | Public | Cancels a booking via MCP B (`cancel_booking`). |
| `GET` | `/api/v1/mcp/inspector` | Public | Lists connected MCP servers, discovered tools (`listTools`), resources (`listResources`), and recent JSON-RPC execution traces. |

## 2. Standard Envelopes

### Success Envelope (`200 OK` / `201 Created`)
```typescript
interface ApiSuccessEnvelope<T> {
  data: T;
}
```

### Error Envelope (`400` / `404` / `409` / `422` / `500`)
```typescript
interface ApiErrorEnvelope {
  error: {
    code:
      | "VALIDATION_ERROR"
      | "NOT_FOUND"
      | "CONFLICT"
      | "MCP_TOOL_ERROR"
      | "INTERNAL_ERROR";
    message: string;
    details?: unknown;
  };
}
```

## 3. Core Contracts

### `POST /api/v1/chat`
- **Headers**: `Content-Type: application/json`, optional `Idempotency-Key: string`
- **Request**:
  ```typescript
  {
    sessionId: string;
    message: string;
    history?: Array<{ role: "user" | "assistant"; content: string }>;
  }
  ```
- **Response (`200 OK`)**:
  ```typescript
  {
    data: {
      reply: string;
      engineUsed: "gemini" | "ollama" | "openai" | "deterministic-mcp-planner";
      vehicles: Vehicle[];
      booking: Booking | null;
      traces: McpTraceEvent[];
    }
  }
  ```

### `POST /api/v1/bookings`
- **Headers**: `Idempotency-Key` (optional; generated if omitted, strictly enforced for deduplication in MCP B).
- **Status Codes**:
  - `201 Created` on new persisted booking
  - `200 OK` if replay matches an existing `Idempotency-Key`
  - `404 Not Found` if `vehicleId` does not exist in MCP A
  - `409 Conflict` if `vehicleId` is not `available` or overlaps with active dates
  - `422 Unprocessable Entity` on Zod schema failure
