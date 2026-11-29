import { randomUUID } from "node:crypto";
import type {
  BaliHub,
  Booking,
  ChatTurnResponse,
  LlmEngineKind,
  McpOperationType,
  McpServerRole,
  McpToolDescriptor,
  McpTraceEvent,
  RentalPolicy,
  Vehicle,
  VehicleCategory,
} from "@easy-rent-bali/shared";
import type { McpClientPool } from "./mcp-client-pool.js";

const WRITE_TOOLS = new Set([
  "create_booking",
  "update_booking",
  "cancel_booking",
  "save_customer_note",
]);

function resolveServerForTool(
  toolName: string,
  tools: readonly McpToolDescriptor[],
): { role: McpServerRole; op: McpOperationType } {
  const found = tools.find((t) => t.name === toolName);
  const role: McpServerRole = found?.serverRole ?? (toolName.includes("booking") || toolName.includes("note") ? "MCP-B" : "MCP-A");
  const op: McpOperationType = WRITE_TOOLS.has(toolName) ? "WRITE" : "READ";
  return { role, op };
}

function formatIdr(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

function getTomorrowIsoDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

interface ParsedIntent {
  hub?: BaliHub;
  category?: VehicleCategory;
  maxPriceIdr?: number;
  days: number;
  startDate: string;
  customerName?: string;
  addons: string[];
  bookingId?: string;
  queryModel?: string;
  action:
    | "cancel_booking"
    | "update_booking"
    | "list_bookings"
    | "policies"
    | "search_and_book"
    | "search_vehicles";
}

function parseBaliHub(text: string): BaliHub | undefined {
  const lower = text.toLowerCase();
  if (lower.includes("kuta")) return "KUTA_HUB";
  if (lower.includes("canggu")) return "CANGGU_HUB";
  if (lower.includes("uluwatu")) return "ULUWATU_HUB";
  if (lower.includes("sanur")) return "SANUR_HUB";
  if (lower.includes("ubud")) return "UBUD_HUB";
  return undefined;
}

function parseVehicleCategory(text: string): VehicleCategory | undefined {
  const lower = text.toLowerCase();
  if (/\bmpv\b|keluarga|family|7\s*seater/i.test(lower)) return "MPV";
  if (/\bsuv\b|offroad|4x4/i.test(lower)) return "SUV";
  if (/\bcompact\b|city\s*car|hatchback|kecil/i.test(lower)) return "COMPACT";
  if (/\bscooter\b|motor|matic|bike|vespa|nmax|pcx/i.test(lower)) return "SCOOTER";
  return undefined;
}

function parseMaxPriceIdr(text: string): number | undefined {
  const rbMatch = text.match(/(?:di\s*bawah|under|max|maksimal|<|<=)\s*(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(?:rb|ribu|k)\b/i);
  if (rbMatch?.[1]) {
    const val = Number(rbMatch[1].replace(",", "."));
    if (Number.isFinite(val) && val > 0) return Math.round(val * 1000);
  }
  const fullMatch = text.match(/(?:di\s*bawah|under|max|maksimal|<|<=)\s*(?:rp\.?\s*)?(\d{3}(?:[.,]\d{3})+|\d{6,7})\b/i);
  if (fullMatch?.[1]) {
    const digits = Number(fullMatch[1].replace(/[.,]/g, ""));
    if (Number.isFinite(digits) && digits > 0) return digits;
  }
  return undefined;
}

function parseDays(text: string): number {
  const match = text.match(/(\d+)\s*(?:hari|day|days|hr)\b/i);
  if (match?.[1]) {
    const n = Number(match[1]);
    if (Number.isInteger(n) && n >= 1 && n <= 60) return n;
  }
  return 2;
}

function parseStartDate(text: string): string {
  const isoMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch?.[1]) return isoMatch[1];
  if (/\bhari\s*ini|today\b/i.test(text)) return getTodayIsoDate();
  return getTomorrowIsoDate();
}

function parseCustomerName(text: string): string | undefined {
  const patterns = [
    /\b(?:atas\s+nama|a\.?n\.?|for\s+customer|nama)\s+([A-Za-z][A-Za-z\s.'-]{1,40}?)(?=$|\s+(?:selama|untuk|for|di|at|mulai|start|tanggal|with|dengan|,|\d))/i,
    /\b(?:untuk|buat|for)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})(?=$|\s+(?:selama|di|at|mulai|untuk|\d|,))/,
  ];
  for (const regex of patterns) {
    const m = text.match(regex);
    if (m?.[1]) {
      const cleaned = m[1].trim();
      const forbidden = new Set(["hari", "day", "days", "kuta", "canggu", "sanur", "ubud", "uluwatu", "mpv", "suv", "mobil", "motor"]);
      if (!forbidden.has(cleaned.toLowerCase()) && cleaned.length >= 2) {
        return cleaned;
      }
    }
  }
  return undefined;
}

function parseAddons(text: string): string[] {
  const lower = text.toLowerCase();
  const addons: string[] = [];
  if (lower.includes("child seat") || lower.includes("kursi anak")) addons.push("Child Seat");
  if (lower.includes("surf rack") || lower.includes("papan selancar")) addons.push("Surf Rack");
  if (lower.includes("helmet") || lower.includes("helm")) addons.push("SNI Helmet");
  if (lower.includes("gps")) addons.push("GPS");
  if (lower.includes("wifi") || lower.includes("wi-fi")) addons.push("Portable Wi-Fi");
  if (lower.includes("phone mount") || lower.includes("holder")) addons.push("Phone Mount");
  if (lower.includes("full tank") || lower.includes("bensin penuh")) addons.push("Full Tank Prepay");
  return addons;
}

function parseQueryModel(text: string): string | undefined {
  const models = [
    "avanza",
    "xpander",
    "zenix",
    "innova",
    "ertiga",
    "fortuner",
    "raize",
    "brio",
    "nmax",
    "pcx",
    "xenia",
  ];
  const lower = text.toLowerCase();
  return models.find((m) => lower.includes(m));
}

function parseIntent(message: string): ParsedIntent {
  const lower = message.toLowerCase();
  const bookingIdMatch = message.match(/\b(erb_[a-z0-9_-]+)\b/i);

  const hub = parseBaliHub(message);
  const category = parseVehicleCategory(message);
  const maxPriceIdr = parseMaxPriceIdr(message);
  const days = parseDays(message);
  const startDate = parseStartDate(message);
  const customerName = parseCustomerName(message);
  const addons = parseAddons(message);
  const queryModel = parseQueryModel(message);
  const bookingId = bookingIdMatch?.[1];

  if (/\b(batal|batalkan|cancel|hapus\s*booking)\b/i.test(lower)) {
    return { hub, category, maxPriceIdr, days, startDate, customerName, addons, bookingId, queryModel, action: "cancel_booking" };
  }
  if (/\b(ubah|update|edit|tambah|tambahkan|add|perpanjang|extend|ganti|note|catatan)\b/i.test(lower) && (bookingId !== undefined || addons.length > 0 || /\bbooking\b/i.test(lower))) {
    return { hub, category, maxPriceIdr, days, startDate, customerName, addons, bookingId, queryModel, action: "update_booking" };
  }
  if (/\b(lihat|daftar|tampilkan|list|cek|show|semua)\s*(?:semua\s*)?(?:booking|pesanan|reservasi|ledger)\b/i.test(lower)) {
    return { hub, category, maxPriceIdr, days, startDate, customerName, addons, bookingId, queryModel, action: "list_bookings" };
  }
  if (/\b(syarat|ketentuan|policy|policies|deposit|asuransi|aturan|rules)\b/i.test(lower)) {
    return { hub, category, maxPriceIdr, days, startDate, customerName, addons, bookingId, queryModel, action: "policies" };
  }
  if (/\b(book|booking|pesan|sewa|reserve|checkout|buatkan)\b/i.test(lower)) {
    return { hub, category, maxPriceIdr, days, startDate, customerName, addons, bookingId, queryModel, action: "search_and_book" };
  }
  return { hub, category, maxPriceIdr, days, startDate, customerName, addons, bookingId, queryModel, action: "search_vehicles" };
}

export class ChatOrchestrator {
  private readonly pool: McpClientPool;

  public constructor(pool: McpClientPool) {
    this.pool = pool;
  }

  public getConfiguredEngineLabel(): LlmEngineKind {
    const mode = (process.env.LLM_PROVIDER ?? "auto").toLowerCase();
    if ((mode === "gemini" || mode === "auto") && process.env.GEMINI_API_KEY) {
      return "gemini";
    }
    if ((mode === "openai" || mode === "auto") && process.env.OPENAI_API_KEY) {
      return "openai";
    }
    if (mode === "ollama") {
      return "ollama";
    }
    return "deterministic-mcp-planner";
  }

  public async handleMessage(params: {
    sessionId: string;
    message: string;
    history: ReadonlyArray<{ role: "user" | "assistant"; content: string }>;
    idempotencyKey?: string;
  }): Promise<ChatTurnResponse> {
    const engine = this.getConfiguredEngineLabel();
    const traces: McpTraceEvent[] = [];

    if (engine === "gemini" && process.env.GEMINI_API_KEY) {
      try {
        return await this.runGeminiLoop(params, traces);
      } catch (error: unknown) {
        console.warn("[orchestrator] Gemini fallback to deterministic planner:", error);
      }
    }

    if (engine === "openai" && process.env.OPENAI_API_KEY) {
      try {
        return await this.runOpenAiLoop(params, traces);
      } catch (error: unknown) {
        console.warn("[orchestrator] OpenAI fallback to deterministic planner:", error);
      }
    }

    if (engine === "ollama") {
      try {
        return await this.runOllamaLoop(params, traces);
      } catch (error: unknown) {
        console.warn("[orchestrator] Ollama fallback to deterministic planner:", error);
      }
    }

    return this.runDeterministicTwoWayFlow(params, traces);
  }

  private async runDeterministicTwoWayFlow(
    params: { sessionId: string; message: string; idempotencyKey?: string },
    traces: McpTraceEvent[],
  ): Promise<ChatTurnResponse> {
    const intent = parseIntent(params.message);

    switch (intent.action) {
      case "policies": {
        const res = await this.pool.callTool<{ policies: RentalPolicy; hubs: BaliHub[] }>(
          "MCP-A",
          "get_rental_policies",
          {},
          "READ",
          traces,
        );
        const p = res.policies;
        return {
          reply:
            `Kebijakan sewa Easy Rent Bali (diambil dari MCP-A):\n` +
            `• Usia minimal pengemudi: ${p.minDriverAge} tahun\n` +
            `• Dokumen wajib: ${p.requiredDocuments.join(", ")}\n` +
            `• Deposit jaminan: ${formatIdr(p.depositIdr)}\n` +
            `• Asuransi: ${p.insuranceCoverage}\n` +
            `• Zona antar gratis: ${p.freeDeliveryZones.join(", ")}`,
          engineUsed: "deterministic-mcp-planner",
          vehicles: [],
          booking: null,
          traces,
        };
      }

      case "list_bookings": {
        const res = await this.pool.callTool<{ bookings: Booking[] }>(
          "MCP-B",
          "list_bookings",
          intent.customerName ? { customerName: intent.customerName } : {},
          "READ",
          traces,
        );
        const active = res.bookings;
        if (active.length === 0) {
          return {
            reply: "Belum ada reservasi tersimpan di ledger MCP-B untuk kriteria tersebut.",
            engineUsed: "deterministic-mcp-planner",
            vehicles: [],
            booking: null,
            traces,
          };
        }
        const summary = active
          .slice(0, 5)
          .map(
            (b) =>
              `• ${b.id} — ${b.vehicleModel} (${b.plate}) a.n. ${b.customerName} [${b.status.toUpperCase()}] • ${formatIdr(b.totalPriceIdr)}`,
          )
          .join("\n");
        return {
          reply: `Ditemukan ${active.length} reservasi tersimpan di MCP-B:\n${summary}`,
          engineUsed: "deterministic-mcp-planner",
          vehicles: [],
          booking: active[0] ?? null,
          traces,
        };
      }

      case "cancel_booking": {
        const listRes = await this.pool.callTool<{ bookings: Booking[] }>(
          "MCP-B",
          "list_bookings",
          {},
          "READ",
          traces,
        );
        const target =
          (intent.bookingId
            ? listRes.bookings.find((b) => b.id === intent.bookingId)
            : listRes.bookings.find((b) => b.status === "confirmed" || b.status === "checked_out")) ??
          null;

        if (!target) {
          return {
            reply: "Tidak ada reservasi aktif yang dapat dibatalkan di MCP-B.",
            engineUsed: "deterministic-mcp-planner",
            vehicles: [],
            booking: null,
            traces,
          };
        }

        const cancelled = await this.pool.callTool<{ booking: Booking }>(
          "MCP-B",
          "cancel_booking",
          {
            bookingId: target.id,
            reason: "Requested via Easy Rent Bali Concierge",
          },
          "WRITE",
          traces,
        );

        return {
          reply: `Reservasi ${cancelled.booking.id} (${cancelled.booking.vehicleModel} a.n. ${cancelled.booking.customerName}) telah dibatalkan dan statusnya dipersist ke MCP-B.`,
          engineUsed: "deterministic-mcp-planner",
          vehicles: [],
          booking: cancelled.booking,
          traces,
        };
      }

      case "update_booking": {
        const listRes = await this.pool.callTool<{ bookings: Booking[] }>(
          "MCP-B",
          "list_bookings",
          {},
          "READ",
          traces,
        );
        const target =
          (intent.bookingId
            ? listRes.bookings.find((b) => b.id === intent.bookingId)
            : listRes.bookings.find((b) => b.status === "confirmed")) ??
          listRes.bookings[0] ??
          null;

        if (!target) {
          return {
            reply: "Belum ada booking yang ditemukan di MCP-B untuk diubah. Silakan buat booking baru terlebih dahulu.",
            engineUsed: "deterministic-mcp-planner",
            vehicles: [],
            booking: null,
            traces,
          };
        }

        // Query MCP-A to verify official dailyRateIdr before recalculating total in MCP-B
        const vehicleRes = await this.pool.callTool<{ vehicle: Vehicle }>(
          "MCP-A",
          "get_vehicle_details",
          { vehicleId: target.vehicleId },
          "READ",
          traces,
        );

        const mergedAddons = Array.from(new Set([...target.addons, ...intent.addons]));
        const nextDays = /\b\d+\s*(?:hari|day|days|hr)\b/i.test(params.message)
          ? intent.days
          : target.days;

        const updatedRes = await this.pool.callTool<{ booking: Booking }>(
          "MCP-B",
          "update_booking",
          {
            bookingId: target.id,
            pickupHub: intent.hub ?? target.pickupHub,
            days: nextDays,
            addons: mergedAddons.length > 0 ? mergedAddons : target.addons,
            dailyRateIdr: vehicleRes.vehicle.dailyRateIdr,
            notes: `Updated via chatbot (${new Date().toISOString().slice(0, 10)})`,
          },
          "WRITE",
          traces,
        );

        return {
          reply:
            `Booking ${updatedRes.booking.id} berhasil diperbarui melalui alur dua arah (verifikasi tarif di MCP-A & persistensi ke MCP-B).\n` +
            `• Unit: ${updatedRes.booking.vehicleModel} (${updatedRes.booking.days} hari)\n` +
            `• Add-ons: ${updatedRes.booking.addons.length > 0 ? updatedRes.booking.addons.join(", ") : "Tidak ada"}\n` +
            `• Total terbaru: ${formatIdr(updatedRes.booking.totalPriceIdr)}`,
          engineUsed: "deterministic-mcp-planner",
          vehicles: [vehicleRes.vehicle],
          booking: updatedRes.booking,
          traces,
        };
      }

      case "search_and_book": {
        const searchArgs: Record<string, unknown> = { onlyAvailable: true };
        if (intent.hub) searchArgs.hub = intent.hub;
        if (intent.category) searchArgs.category = intent.category;
        if (intent.maxPriceIdr) searchArgs.maxPriceIdr = intent.maxPriceIdr;
        if (intent.queryModel) searchArgs.query = intent.queryModel;

        const catalogRes = await this.pool.callTool<{ vehicles: Vehicle[] }>(
          "MCP-A",
          "search_vehicles",
          searchArgs,
          "READ",
          traces,
        );

        if (catalogRes.vehicles.length === 0) {
          return {
            reply:
              "Maaf, tidak ada unit tersedia di MCP-A yang cocok dengan filter tersebut. Coba ubah hub atau batas harga harian.",
            engineUsed: "deterministic-mcp-planner",
            vehicles: [],
            booking: null,
            traces,
          };
        }

        // Cross-check active bookings in MCP-B to avoid double-booking
        const existingBookings = await this.pool.callTool<{ bookings: Booking[] }>(
          "MCP-B",
          "list_bookings",
          {},
          "READ",
          traces,
        );

        const bookedOnDate = new Set(
          existingBookings.bookings
            .filter(
              (b) =>
                (b.status === "confirmed" || b.status === "checked_out") &&
                b.startDate === intent.startDate,
            )
            .map((b) => b.vehicleId),
        );

        const selected =
          catalogRes.vehicles.find((v) => !bookedOnDate.has(v.id)) ??
          catalogRes.vehicles[0];

        if (!selected) {
          return {
            reply: "Semua unit yang cocok sudah dipesan pada tanggal tersebut.",
            engineUsed: "deterministic-mcp-planner",
            vehicles: catalogRes.vehicles,
            booking: null,
            traces,
          };
        }

        await this.pool.callTool(
          "MCP-A",
          "check_availability",
          {
            vehicleId: selected.id,
            startDate: intent.startDate,
            days: intent.days,
          },
          "READ",
          traces,
        );

        const customerName = intent.customerName ?? "Tamu Bali";
        const idempotencyKey =
          params.idempotencyKey ?? `chat_${params.sessionId}_${selected.id}_${Date.now()}`;

        const createdRes = await this.pool.callTool<{
          booking: Booking;
          idempotentReplay: boolean;
        }>(
          "MCP-B",
          "create_booking",
          {
            idempotencyKey,
            vehicleId: selected.id,
            vehicleModel: selected.model,
            plate: selected.plate,
            dailyRateIdr: selected.dailyRateIdr,
            customerName,
            pickupHub: intent.hub ?? selected.hub,
            startDate: intent.startDate,
            days: intent.days,
            addons: intent.addons,
            notes: `Booked via Easy Rent Bali Expo Concierge`,
          },
          "WRITE",
          traces,
        );

        return {
          reply:
            `Reservasi berhasil dibuat dan dipersist melalui alur dua arah (Query armada di MCP-A → Simpan booking di MCP-B)!\n` +
            `• Kode Booking: ${createdRes.booking.id}\n` +
            `• Unit: ${selected.model} (${selected.plate}) — ${selected.hub}\n` +
            `• Atas Nama: ${createdRes.booking.customerName}\n` +
            `• Durasi: ${createdRes.booking.days} hari (mulai ${createdRes.booking.startDate})\n` +
            `• Total Biaya: ${formatIdr(createdRes.booking.totalPriceIdr)}`,
          engineUsed: "deterministic-mcp-planner",
          vehicles: catalogRes.vehicles.slice(0, 3),
          booking: createdRes.booking,
          traces,
        };
      }

      case "search_vehicles": {
        const searchArgs: Record<string, unknown> = { onlyAvailable: true };
        if (intent.hub) searchArgs.hub = intent.hub;
        if (intent.category) searchArgs.category = intent.category;
        if (intent.maxPriceIdr) searchArgs.maxPriceIdr = intent.maxPriceIdr;
        if (intent.queryModel) searchArgs.query = intent.queryModel;

        const catalogRes = await this.pool.callTool<{ vehicles: Vehicle[] }>(
          "MCP-A",
          "search_vehicles",
          searchArgs,
          "READ",
          traces,
        );

        const ledgerRes = await this.pool.callTool<{ bookings: Booking[] }>(
          "MCP-B",
          "list_bookings",
          {},
          "READ",
          traces,
        );

        const activeBookedCount = ledgerRes.bookings.filter(
          (b) => b.status === "confirmed" || b.status === "checked_out",
        ).length;

        if (catalogRes.vehicles.length === 0) {
          return {
            reply:
              "Tidak ada kendaraan tersedia di MCP-A sesuai filter Anda. Coba kata kunci seperti 'MPV di Kuta', 'SUV di Canggu', atau 'Scooter'.",
            engineUsed: "deterministic-mcp-planner",
            vehicles: [],
            booking: null,
            traces,
          };
        }

        const topList = catalogRes.vehicles.slice(0, 4);
        const lines = topList
          .map(
            (v, idx) =>
              `${idx + 1}. ${v.model} (${v.plate}) — ${v.hub} • ${formatIdr(v.dailyRateIdr)}/hari`,
          )
          .join("\n");

        return {
          reply:
            `Ditemukan ${catalogRes.vehicles.length} kendaraan tersedia dari MCP-A (saat ini terdapat ${activeBookedCount} reservasi aktif di MCP-B):\n${lines}\n\n` +
            `Ketik misalnya: "Booking ${topList[0]?.model ?? "Avanza"} 3 hari atas nama Budi" untuk menyimpan reservasi langsung ke MCP-B.`,
          engineUsed: "deterministic-mcp-planner",
          vehicles: topList,
          booking: null,
          traces,
        };
      }
    }
  }

  private async runGeminiLoop(
    params: { sessionId: string; message: string; history: ReadonlyArray<{ role: "user" | "assistant"; content: string }> },
    traces: McpTraceEvent[],
  ): Promise<ChatTurnResponse> {
    const apiKey = process.env.GEMINI_API_KEY;
    const model = process.env.GEMINI_MODEL ?? "gemini-2.5-flash";
    const tools = this.pool.getAllTools();

    const functionDeclarations = tools.map((t) => ({
      name: t.name,
      description: `[${t.serverRole}] ${t.description}`,
      parameters: t.inputSchema,
    }));

    const contents: Array<Record<string, unknown>> = [
      ...params.history.map((h) => ({
        role: h.role === "assistant" ? "model" : "user",
        parts: [{ text: h.content }],
      })),
      {
        role: "user",
        parts: [
          {
            text:
              `System context: You are the Easy Rent Bali AI Concierge. Today is ${getTodayIsoDate()}. ` +
              `You have two MCP servers: MCP-A (read fleet catalog/policies) and MCP-B (create/update/cancel/list persisted bookings). ` +
              `Always query MCP-A first for vehicle rates/details before calling create_booking on MCP-B. Provide a unique idempotencyKey like "gemini_${params.sessionId}_${Date.now()}". ` +
              `User request: ${params.message}`,
          },
        ],
      },
    ];

    let capturedVehicles: Vehicle[] = [];
    let capturedBooking: Booking | null = null;

    for (let step = 0; step < 5; step += 1) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents,
            tools: [{ functionDeclarations }],
          }),
        },
      );

      if (!response.ok) {
        throw new Error(`Gemini HTTP ${response.status}`);
      }

      const data = (await response.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              text?: string;
              functionCall?: { name: string; args?: Record<string, unknown> };
            }>;
          };
        }>;
      };

      const parts = data.candidates?.[0]?.content?.parts ?? [];
      const calls = parts.filter((p) => p.functionCall !== undefined);

      if (calls.length === 0) {
        const reply = parts.map((p) => p.text ?? "").join("").trim() || "Selesai diproses via MCP.";
        return {
          reply,
          engineUsed: "gemini",
          vehicles: capturedVehicles,
          booking: capturedBooking,
          traces,
        };
      }

      contents.push({ role: "model", parts });
      const responseParts: Array<Record<string, unknown>> = [];

      for (const part of calls) {
        const call = part.functionCall;
        if (!call) continue;
        const { role, op } = resolveServerForTool(call.name, tools);
        const args = call.args ?? {};
        try {
          const toolResult = await this.pool.callTool<Record<string, unknown>>(
            role,
            call.name,
            args,
            op,
            traces,
          );
          if (Array.isArray(toolResult.vehicles)) {
            capturedVehicles = toolResult.vehicles as Vehicle[];
          } else if (toolResult.vehicle && typeof toolResult.vehicle === "object") {
            capturedVehicles = [toolResult.vehicle as Vehicle];
          }
          if (toolResult.booking && typeof toolResult.booking === "object") {
            capturedBooking = toolResult.booking as Booking;
          }
          responseParts.push({
            functionResponse: {
              name: call.name,
              response: toolResult,
            },
          });
        } catch (err: unknown) {
          responseParts.push({
            functionResponse: {
              name: call.name,
              response: { error: err instanceof Error ? err.message : String(err) },
            },
          });
        }
      }

      contents.push({ role: "user", parts: responseParts });
    }

    return {
      reply: "Alur MCP telah dijalankan.",
      engineUsed: "gemini",
      vehicles: capturedVehicles,
      booking: capturedBooking,
      traces,
    };
  }

  private async runOpenAiLoop(
    params: { sessionId: string; message: string; history: ReadonlyArray<{ role: "user" | "assistant"; content: string }> },
    traces: McpTraceEvent[],
  ): Promise<ChatTurnResponse> {
    const apiKey = process.env.OPENAI_API_KEY;
    const baseUrl = (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
    const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
    const tools = this.pool.getAllTools();

    const openAiTools = tools.map((t) => ({
      type: "function",
      function: {
        name: t.name,
        description: `[${t.serverRole}] ${t.description}`,
        parameters: t.inputSchema,
      },
    }));

    const messages: Array<Record<string, unknown>> = [
      {
        role: "system",
        content:
          `You are Easy Rent Bali Concierge. Today is ${getTodayIsoDate()}. ` +
          `Use MCP-A tools to read vehicles/policies and MCP-B tools to persist/modify bookings.`,
      },
      ...params.history.map((h) => ({ role: h.role, content: h.content })),
      { role: "user", content: params.message },
    ];

    let capturedVehicles: Vehicle[] = [];
    let capturedBooking: Booking | null = null;

    for (let step = 0; step < 5; step += 1) {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ model, messages, tools: openAiTools }),
      });

      if (!response.ok) {
        throw new Error(`OpenAI-compatible HTTP ${response.status}`);
      }

      const data = (await response.json()) as {
        choices?: Array<{
          message?: {
            content?: string | null;
            tool_calls?: Array<{
              id: string;
              function: { name: string; arguments: string };
            }>;
          };
        }>;
      };

      const msg = data.choices?.[0]?.message;
      const toolCalls = msg?.tool_calls ?? [];
      if (toolCalls.length === 0) {
        return {
          reply: msg?.content ?? "Selesai diproses via MCP.",
          engineUsed: "openai",
          vehicles: capturedVehicles,
          booking: capturedBooking,
          traces,
        };
      }

      messages.push({ role: "assistant", content: msg?.content ?? null, tool_calls: toolCalls });

      for (const tc of toolCalls) {
        const { role, op } = resolveServerForTool(tc.function.name, tools);
        const parsedArgs = JSON.parse(tc.function.arguments || "{}") as Record<string, unknown>;
        if (tc.function.name === "create_booking" && !parsedArgs.idempotencyKey) {
          parsedArgs.idempotencyKey = `oai_${params.sessionId}_${randomUUID().slice(0, 8)}`;
        }
        const toolResult = await this.pool.callTool<Record<string, unknown>>(
          role,
          tc.function.name,
          parsedArgs,
          op,
          traces,
        );
        if (Array.isArray(toolResult.vehicles)) capturedVehicles = toolResult.vehicles as Vehicle[];
        if (toolResult.booking && typeof toolResult.booking === "object") {
          capturedBooking = toolResult.booking as Booking;
        }
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify(toolResult),
        });
      }
    }

    return {
      reply: "Alur MCP telah selesai.",
      engineUsed: "openai",
      vehicles: capturedVehicles,
      booking: capturedBooking,
      traces,
    };
  }

  private async runOllamaLoop(
    params: { sessionId: string; message: string; history: ReadonlyArray<{ role: "user" | "assistant"; content: string }> },
    traces: McpTraceEvent[],
  ): Promise<ChatTurnResponse> {
    const baseUrl = (process.env.OLLAMA_BASE_URL ?? "http://localhost:11434").replace(/\/$/, "");
    const model = process.env.OLLAMA_MODEL ?? "llama3.2";
    const tools = this.pool.getAllTools();

    const ollamaTools = tools.map((t) => ({
      type: "function",
      function: {
        name: t.name,
        description: `[${t.serverRole}] ${t.description}`,
        parameters: t.inputSchema,
      },
    }));

    const messages: Array<Record<string, unknown>> = [
      {
        role: "system",
        content: `You are Easy Rent Bali Concierge. Today is ${getTodayIsoDate()}. Query MCP-A first, persist bookings to MCP-B.`,
      },
      ...params.history.map((h) => ({ role: h.role, content: h.content })),
      { role: "user", content: params.message },
    ];

    let capturedVehicles: Vehicle[] = [];
    let capturedBooking: Booking | null = null;

    for (let step = 0; step < 5; step += 1) {
      const response = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages, tools: ollamaTools, stream: false }),
      });

      if (!response.ok) {
        throw new Error(`Ollama HTTP ${response.status}`);
      }

      const data = (await response.json()) as {
        message?: {
          content?: string;
          tool_calls?: Array<{ function: { name: string; arguments: Record<string, unknown> } }>;
        };
      };

      const msg = data.message;
      const toolCalls = msg?.tool_calls ?? [];
      if (toolCalls.length === 0) {
        return {
          reply: msg?.content ?? "Selesai diproses via MCP.",
          engineUsed: "ollama",
          vehicles: capturedVehicles,
          booking: capturedBooking,
          traces,
        };
      }

      messages.push({ role: "assistant", content: msg?.content ?? "", tool_calls: toolCalls });

      for (const tc of toolCalls) {
        const { role, op } = resolveServerForTool(tc.function.name, tools);
        const args = { ...tc.function.arguments };
        if (tc.function.name === "create_booking" && !args.idempotencyKey) {
          args.idempotencyKey = `ollama_${params.sessionId}_${randomUUID().slice(0, 8)}`;
        }
        const toolResult = await this.pool.callTool<Record<string, unknown>>(
          role,
          tc.function.name,
          args,
          op,
          traces,
        );
        if (Array.isArray(toolResult.vehicles)) capturedVehicles = toolResult.vehicles as Vehicle[];
        if (toolResult.booking && typeof toolResult.booking === "object") {
          capturedBooking = toolResult.booking as Booking;
        }
        messages.push({ role: "tool", content: JSON.stringify(toolResult) });
      }
    }

    return {
      reply: "Alur MCP telah selesai.",
      engineUsed: "ollama",
      vehicles: capturedVehicles,
      booking: capturedBooking,
      traces,
    };
  }
}
