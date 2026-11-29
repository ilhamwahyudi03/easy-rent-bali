import { NativeModules, Platform } from "react-native";
import type {
  Booking,
  ChatTurnResponse,
  HealthSnapshot,
  InspectorSnapshot,
  Vehicle,
} from "../types/contracts";

export class ApiClientError extends Error {
  public readonly code: string;
  public readonly status: number;

  public constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function resolveDefaultGatewayUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envUrl && envUrl.trim().length > 0) {
    return envUrl.trim().replace(/\/$/, "");
  }

  if (Platform.OS === "web" && typeof window !== "undefined" && window.location?.hostname) {
    return `http://${window.location.hostname}:3001`;
  }

  const sourceCodeModule = NativeModules.SourceCode as { scriptURL?: string } | undefined;
  const scriptUrl = sourceCodeModule?.scriptURL;
  if (typeof scriptUrl === "string") {
    const hostMatch = scriptUrl.match(/^https?:\/\/([^/:]+)/i);
    if (hostMatch?.[1] && hostMatch[1] !== "localhost" && hostMatch[1] !== "127.0.0.1") {
      return `http://${hostMatch[1]}:3001`;
    }
  }

  if (Platform.OS === "android") {
    return "http://10.0.2.2:3001";
  }

  return "http://localhost:3001";
}

interface SuccessEnvelope<T> {
  data: T;
}

interface ErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
  };
}

async function requestJson<T>(
  baseUrl: string,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const cleanBase = baseUrl.replace(/\/$/, "");
  let response: Response;
  try {
    response = await fetch(`${cleanBase}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiClientError(
      "NETWORK_ERROR",
      `Tidak dapat terhubung ke MCP Gateway (${cleanBase}). Pastikan server gateway port 3001 aktif.`,
      0,
    );
  }

  const payload = (await response.json()) as SuccessEnvelope<T> & ErrorEnvelope;

  if (!response.ok) {
    throw new ApiClientError(
      payload.error?.code ?? "HTTP_ERROR",
      payload.error?.message ?? `Request failed (${response.status})`,
      response.status,
    );
  }

  return payload.data;
}

export const GatewayApi = {
  getHealth(baseUrl: string): Promise<HealthSnapshot> {
    return requestJson<HealthSnapshot>(baseUrl, "/api/v1/health");
  },

  sendChat(
    baseUrl: string,
    body: {
      sessionId: string;
      message: string;
      history: ReadonlyArray<{ role: "user" | "assistant"; content: string }>;
      idempotencyKey?: string;
    },
  ): Promise<ChatTurnResponse> {
    return requestJson<ChatTurnResponse>(baseUrl, "/api/v1/chat", {
      method: "POST",
      headers: body.idempotencyKey
        ? { "Idempotency-Key": body.idempotencyKey }
        : undefined,
      body: JSON.stringify({
        sessionId: body.sessionId,
        message: body.message,
        history: body.history,
      }),
    });
  },

  async listVehicles(baseUrl: string): Promise<Vehicle[]> {
    const res = await requestJson<{ vehicles: Vehicle[] }>(
      baseUrl,
      "/api/v1/vehicles?onlyAvailable=false",
    );
    return res.vehicles;
  },

  async listBookings(baseUrl: string): Promise<Booking[]> {
    const res = await requestJson<{ bookings: Booking[] }>(baseUrl, "/api/v1/bookings");
    return res.bookings;
  },

  async addBookingAddon(
    baseUrl: string,
    booking: Booking,
    addon: string,
  ): Promise<Booking> {
    const nextAddons = Array.from(new Set([...booking.addons, addon]));
    const res = await requestJson<{ booking: Booking }>(
      baseUrl,
      `/api/v1/bookings/${encodeURIComponent(booking.id)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ addons: nextAddons }),
      },
    );
    return res.booking;
  },

  async cancelBooking(baseUrl: string, bookingId: string): Promise<Booking> {
    const res = await requestJson<{ booking: Booking }>(
      baseUrl,
      `/api/v1/bookings/${encodeURIComponent(bookingId)}`,
      { method: "DELETE" },
    );
    return res.booking;
  },

  getInspector(baseUrl: string): Promise<InspectorSnapshot> {
    return requestJson<InspectorSnapshot>(baseUrl, "/api/v1/mcp/inspector");
  },
};
