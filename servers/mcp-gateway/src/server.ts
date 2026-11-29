import { realpathSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express, { type Express, type Request, type Response } from "express";
import {
  BaliHubSchema,
  ChatRequestSchema,
  HttpCreateBookingSchema,
  HttpUpdateBookingSchema,
  VehicleCategorySchema,
  type Booking,
  type Vehicle,
} from "@easy-rent-bali/shared";
import { ChatOrchestrator } from "./llm-orchestrator.js";
import { McpClientPool, type McpPoolOptions } from "./mcp-client-pool.js";

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: unknown,
): void {
  res.status(status).json({
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
  });
}

export async function createGatewayApp(options: McpPoolOptions = {}): Promise<{
  app: Express;
  pool: McpClientPool;
  orchestrator: ChatOrchestrator;
}> {
  const pool = new McpClientPool(options);
  await pool.connectAll();
  const orchestrator = new ChatOrchestrator(pool);

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/v1/health", (_req: Request, res: Response) => {
    const servers = pool.getHealth();
    const allConnected = servers.every((s) => s.connected);
    res.status(allConnected ? 200 : 503).json({
      data: {
        status: allConnected ? "healthy" : "degraded",
        service: "easy-rent-bali-mcp-gateway",
        engine: orchestrator.getConfiguredEngineLabel(),
        servers,
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.post("/api/v1/chat", async (req: Request, res: Response) => {
    const parsed = ChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 422, "VALIDATION_ERROR", "Invalid chat payload.", parsed.error.flatten());
      return;
    }

    try {
      const idempotencyHeader = req.header("Idempotency-Key");
      const data = await orchestrator.handleMessage({
        sessionId: parsed.data.sessionId,
        message: parsed.data.message,
        history: parsed.data.history,
        ...(idempotencyHeader ? { idempotencyKey: idempotencyHeader } : {}),
      });
      res.status(200).json({ data });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Failed to process chat turn";
      sendError(res, 500, "MCP_TOOL_ERROR", message);
    }
  });

  app.get("/api/v1/vehicles", async (req: Request, res: Response) => {
    const hubCheck = req.query.hub ? BaliHubSchema.safeParse(req.query.hub) : null;
    if (hubCheck && !hubCheck.success) {
      sendError(res, 422, "VALIDATION_ERROR", "Invalid hub filter.", hubCheck.error.flatten());
      return;
    }

    const catCheck = req.query.category
      ? VehicleCategorySchema.safeParse(req.query.category)
      : null;
    if (catCheck && !catCheck.success) {
      sendError(res, 422, "VALIDATION_ERROR", "Invalid category filter.", catCheck.error.flatten());
      return;
    }

    try {
      const filters: Record<string, unknown> = {
        onlyAvailable: req.query.onlyAvailable === "false" ? false : true,
      };
      if (hubCheck?.success) filters.hub = hubCheck.data;
      if (catCheck?.success) filters.category = catCheck.data;
      if (typeof req.query.query === "string" && req.query.query.trim().length > 0) {
        filters.query = req.query.query.trim();
      }

      const result = await pool.callTool<{ vehicles: Vehicle[] }>(
        "MCP-A",
        "search_vehicles",
        filters,
        "READ",
      );
      res.status(200).json({ data: { vehicles: result.vehicles } });
    } catch (error: unknown) {
      sendError(
        res,
        500,
        "MCP_TOOL_ERROR",
        error instanceof Error ? error.message : "Failed to query vehicles from MCP-A",
      );
    }
  });

  app.get("/api/v1/bookings", async (_req: Request, res: Response) => {
    try {
      const result = await pool.callTool<{ bookings: Booking[] }>(
        "MCP-B",
        "list_bookings",
        {},
        "READ",
      );
      res.status(200).json({ data: { bookings: result.bookings } });
    } catch (error: unknown) {
      sendError(
        res,
        500,
        "MCP_TOOL_ERROR",
        error instanceof Error ? error.message : "Failed to read bookings from MCP-B",
      );
    }
  });

  app.post("/api/v1/bookings", async (req: Request, res: Response) => {
    const parsed = HttpCreateBookingSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 422, "VALIDATION_ERROR", "Invalid booking payload.", parsed.error.flatten());
      return;
    }

    const idempotencyKey = req.header("Idempotency-Key") ?? `api_${randomUUID()}`;

    try {
      const vehicleRes = await pool.callTool<{ vehicle: Vehicle }>(
        "MCP-A",
        "get_vehicle_details",
        { vehicleId: parsed.data.vehicleId },
        "READ",
      );
      const vehicle = vehicleRes.vehicle;
      const startDate =
        parsed.data.startDate ?? new Date(Date.now() + 86400000).toISOString().slice(0, 10);

      const created = await pool.callTool<{ booking: Booking; idempotentReplay: boolean }>(
        "MCP-B",
        "create_booking",
        {
          idempotencyKey,
          vehicleId: vehicle.id,
          vehicleModel: vehicle.model,
          plate: vehicle.plate,
          dailyRateIdr: vehicle.dailyRateIdr,
          customerName: parsed.data.customerName,
          customerPhone: parsed.data.customerPhone ?? null,
          pickupHub: parsed.data.pickupHub ?? vehicle.hub,
          startDate,
          days: parsed.data.days,
          addons: parsed.data.addons,
          notes: parsed.data.notes ?? null,
        },
        "WRITE",
      );

      res.status(created.idempotentReplay ? 200 : 201).json({
        data: {
          booking: created.booking,
          idempotentReplay: created.idempotentReplay,
        },
      });
    } catch (error: unknown) {
      const mcpCode = (error as Error & { mcpCode?: string }).mcpCode;
      const message = error instanceof Error ? error.message : "Failed to create booking";
      if (mcpCode === "CONFLICT") {
        sendError(res, 409, "CONFLICT", message);
        return;
      }
      if (message.includes("not found")) {
        sendError(res, 404, "NOT_FOUND", message);
        return;
      }
      sendError(res, 500, "MCP_TOOL_ERROR", message);
    }
  });

  app.patch("/api/v1/bookings/:id", async (req: Request, res: Response) => {
    const parsed = HttpUpdateBookingSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 422, "VALIDATION_ERROR", "Invalid update payload.", parsed.error.flatten());
      return;
    }

    const bookingId = req.params.id;
    if (!bookingId) {
      sendError(res, 400, "VALIDATION_ERROR", "Missing booking id.");
      return;
    }

    try {
      const updated = await pool.callTool<{ booking: Booking }>(
        "MCP-B",
        "update_booking",
        {
          bookingId,
          ...parsed.data,
        },
        "WRITE",
      );
      res.status(200).json({ data: { booking: updated.booking } });
    } catch (error: unknown) {
      const mcpCode = (error as Error & { mcpCode?: string }).mcpCode;
      const message = error instanceof Error ? error.message : "Failed to update booking";
      sendError(res, mcpCode === "NOT_FOUND" ? 404 : 500, mcpCode ?? "MCP_TOOL_ERROR", message);
    }
  });

  app.delete("/api/v1/bookings/:id", async (req: Request, res: Response) => {
    const bookingId = req.params.id;
    if (!bookingId) {
      sendError(res, 400, "VALIDATION_ERROR", "Missing booking id.");
      return;
    }

    try {
      const cancelled = await pool.callTool<{ booking: Booking }>(
        "MCP-B",
        "cancel_booking",
        { bookingId, reason: "Cancelled from Ledger tab" },
        "WRITE",
      );
      res.status(200).json({ data: { booking: cancelled.booking } });
    } catch (error: unknown) {
      const mcpCode = (error as Error & { mcpCode?: string }).mcpCode;
      const message = error instanceof Error ? error.message : "Failed to cancel booking";
      sendError(res, mcpCode === "NOT_FOUND" ? 404 : 500, mcpCode ?? "MCP_TOOL_ERROR", message);
    }
  });

  app.get("/api/v1/mcp/inspector", (_req: Request, res: Response) => {
    res.status(200).json({
      data: {
        engine: orchestrator.getConfiguredEngineLabel(),
        servers: pool.getHealth(),
        tools: pool.getAllTools(),
        resources: pool.getAllResources(),
        traces: pool.getTraceHistory(),
      },
    });
  });

  return { app, pool, orchestrator };
}

function isSameEntryFile(argvPath: string | undefined, metaUrl: string): boolean {
  if (!argvPath) {
    return false;
  }
  const normalize = (p: string): string => {
    let resolved = path.resolve(p);
    try {
      resolved = realpathSync(resolved);
    } catch {
      // Fall back to path.resolve if path is virtual or cannot be realpath'd
    }
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  return normalize(argvPath) === normalize(fileURLToPath(metaUrl));
}

const isEntryModule = isSameEntryFile(process.argv[1], import.meta.url);

if (isEntryModule) {
  const port = Number(process.env.PORT ?? 3001);
  createGatewayApp()
    .then(({ app, pool }) => {
      const server = app.listen(port, "0.0.0.0", () => {
        console.log(
          `[mcp-gateway] Easy Rent Bali MCP Gateway listening on http://0.0.0.0:${port}`,
        );
        console.log(`[mcp-gateway] Connected MCP servers:`, pool.getHealth());
      });

      const shutdown = async () => {
        server.close();
        await pool.closeAll();
        process.exit(0);
      };

      process.on("SIGINT", shutdown);
      process.on("SIGTERM", shutdown);
    })
    .catch((err: unknown) => {
      console.error("[mcp-gateway] Failed to start:", err);
      process.exit(1);
    });
}
