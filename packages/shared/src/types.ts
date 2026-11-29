declare const __brand: unique symbol;
type Brand<B> = { readonly [__brand]: B };
export type Branded<T, B> = T & Brand<B>;

export type VehicleId = Branded<string, "VehicleId">;
export type BookingId = Branded<string, "BookingId">;
export type SessionId = Branded<string, "SessionId">;

export function makeVehicleId(raw: string): VehicleId {
  if (!/^[a-z0-9_]{3,40}$/i.test(raw)) {
    throw new Error(`Invalid VehicleId format: ${raw}`);
  }
  return raw as VehicleId;
}

export function makeBookingId(raw: string): BookingId {
  if (!/^[a-z0-9_-]{4,50}$/i.test(raw)) {
    throw new Error(`Invalid BookingId format: ${raw}`);
  }
  return raw as BookingId;
}

export function makeSessionId(raw: string): SessionId {
  if (raw.trim().length < 2) {
    throw new Error(`Invalid SessionId: ${raw}`);
  }
  return raw.trim() as SessionId;
}

export function assertUnreachable(value: never): never {
  throw new Error(`Unhandled discriminated union member: ${JSON.stringify(value)}`);
}

export const BALI_HUBS = [
  "KUTA_HUB",
  "CANGGU_HUB",
  "ULUWATU_HUB",
  "SANUR_HUB",
  "UBUD_HUB",
] as const;

export type BaliHub = (typeof BALI_HUBS)[number];

export const VEHICLE_CATEGORIES = ["MPV", "SUV", "COMPACT", "SCOOTER"] as const;
export type VehicleCategory = (typeof VEHICLE_CATEGORIES)[number];

export const VEHICLE_STATUSES = ["available", "rented", "maintenance"] as const;
export type VehicleStatus = (typeof VEHICLE_STATUSES)[number];

export const BOOKING_STATUSES = [
  "confirmed",
  "checked_out",
  "completed",
  "cancelled",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export interface Vehicle {
  readonly id: VehicleId;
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

export interface RentalPolicy {
  readonly minDriverAge: number;
  readonly requiredDocuments: readonly string[];
  readonly depositIdr: number;
  readonly insuranceCoverage: string;
  readonly freeDeliveryZones: readonly BaliHub[];
  readonly lateFeePerHourIdr: number;
}

export interface Booking {
  readonly id: BookingId;
  readonly idempotencyKey: string;
  readonly vehicleId: VehicleId;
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

export type McpServerRole = "MCP-A" | "MCP-B";
export type McpOperationType = "READ" | "WRITE";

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

export type LlmEngineKind =
  | "gemini"
  | "ollama"
  | "openai"
  | "deterministic-mcp-planner";

export interface ChatTurnResponse {
  readonly reply: string;
  readonly engineUsed: LlmEngineKind;
  readonly vehicles: readonly Vehicle[];
  readonly booking: Booking | null;
  readonly traces: readonly McpTraceEvent[];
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

export interface McpServerHealth {
  readonly role: McpServerRole;
  readonly name: string;
  readonly transport: "stdio";
  readonly connected: boolean;
  readonly toolCount: number;
  readonly resourceCount: number;
}
