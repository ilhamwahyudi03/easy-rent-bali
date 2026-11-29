export type BaliHub =
  | "KUTA_HUB"
  | "CANGGU_HUB"
  | "ULUWATU_HUB"
  | "SANUR_HUB"
  | "UBUD_HUB";

export type VehicleCategory = "MPV" | "SUV" | "COMPACT" | "SCOOTER";
export type VehicleStatus = "available" | "rented" | "maintenance";
export type BookingStatus = "confirmed" | "checked_out" | "completed" | "cancelled";
export type McpServerRole = "MCP-A" | "MCP-B";
export type McpOperationType = "READ" | "WRITE";

export interface Vehicle {
  readonly id: string;
  readonly plate: string;
  readonly model: string;
  readonly category: VehicleCategory;
  readonly hub: BaliHub;
  readonly seats: number;
  readonly transmission: "Automatic" | "Manual";
  readonly dailyRateIdr: number;
  readonly status: VehicleStatus;
  readonly batteryVoltage: number;
  readonly fuelPercent: number;
  readonly features: readonly string[];
}

export interface Booking {
  readonly id: string;
  readonly idempotencyKey: string;
  readonly vehicleId: string;
  readonly vehicleModel: string;
  readonly plate: string;
  readonly customerName: string;
  readonly customerPhone: string | null;
  readonly pickupHub: BaliHub;
  readonly startDate: string;
  readonly days: number;
  readonly addons: readonly string[];
  readonly totalPriceIdr: number;
  readonly status: BookingStatus;
  readonly notes: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface McpTraceEvent {
  readonly id: string;
  readonly serverRole: McpServerRole;
  readonly serverName: string;
  readonly operation: McpOperationType;
  readonly method: "tools/call" | "resources/read";
  readonly toolOrUri: string;
  readonly input: Record<string, unknown>;
  readonly outputPreview: string;
  readonly success: boolean;
  readonly durationMs: number;
  readonly timestamp: string;
}

export interface ChatTurnResponse {
  readonly reply: string;
  readonly engineUsed: "gemini" | "ollama" | "openai" | "deterministic-mcp-planner";
  readonly vehicles: readonly Vehicle[];
  readonly booking: Booking | null;
  readonly traces: readonly McpTraceEvent[];
}

export interface McpServerHealth {
  readonly role: McpServerRole;
  readonly name: string;
  readonly transport: "stdio";
  readonly connected: boolean;
  readonly toolCount: number;
  readonly resourceCount: number;
}

export interface McpToolDescriptor {
  readonly serverRole: McpServerRole;
  readonly serverName: string;
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
}

export interface McpResourceDescriptor {
  readonly serverRole: McpServerRole;
  readonly serverName: string;
  readonly uri: string;
  readonly name: string;
  readonly description: string;
}

export interface HealthSnapshot {
  readonly status: "healthy" | "degraded";
  readonly service: string;
  readonly engine: string;
  readonly servers: readonly McpServerHealth[];
  readonly timestamp: string;
}

export interface InspectorSnapshot {
  readonly engine: string;
  readonly servers: readonly McpServerHealth[];
  readonly tools: readonly McpToolDescriptor[];
  readonly resources: readonly McpResourceDescriptor[];
  readonly traces: readonly McpTraceEvent[];
}

export interface ChatMessage {
  readonly id: string;
  readonly role: "user" | "assistant";
  readonly text: string;
  readonly vehicles?: readonly Vehicle[];
  readonly booking?: Booking | null;
  readonly traces?: readonly McpTraceEvent[];
  readonly engineUsed?: string;
  readonly createdAt: string;
  readonly error?: boolean;
}
