import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import type { ChatTurnResponse } from "@easy-rent-bali/shared";
import { createGatewayApp } from "../server.js";

test("Two-way MCP integration: queries MCP-A catalog and persists booking to MCP-B disk ledger", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "erb-mcp-test-"));
  const tempLedgerPath = path.join(tempDir, "bookings.json");
  await writeFile(tempLedgerPath, JSON.stringify({ bookings: [] }), "utf8");

  const { app, pool } = await createGatewayApp({
    bookingLedgerPath: tempLedgerPath,
  });

  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Verify both MCP servers are connected over stdio
    const healthRes = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as {
      data: {
        status: string;
        servers: Array<{ role: string; connected: boolean; toolCount: number }>;
      };
    };
    assert.equal(healthJson.data.status, "healthy");
    assert.equal(healthJson.data.servers.length, 2);
    assert.ok(healthJson.data.servers.every((s) => s.connected && s.toolCount >= 4));

    // 2. Execute natural-language two-way MCP chat prompt
    const chatRes = await fetch(`${baseUrl}/api/v1/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": "test-two-way-kuta-001",
      },
      body: JSON.stringify({
        sessionId: "test_session_1",
        message: "Carikan MPV di Kuta di bawah 400rb untuk 3 hari lalu booking atas nama Budi Santoso",
      }),
    });
    assert.equal(chatRes.status, 200);
    const chatBody = (await chatRes.json()) as { data: ChatTurnResponse };

    // Must have queried MCP-A and written to MCP-B
    const mcpARead = chatBody.data.traces.find(
      (t) => t.serverRole === "MCP-A" && t.operation === "READ" && t.success,
    );
    const mcpBWrite = chatBody.data.traces.find(
      (t) =>
        t.serverRole === "MCP-B" &&
        t.operation === "WRITE" &&
        t.toolOrUri === "create_booking" &&
        t.success,
    );
    assert.ok(mcpARead, "Expected READ trace from MCP-A");
    assert.ok(mcpBWrite, "Expected WRITE create_booking trace on MCP-B");
    assert.ok(chatBody.data.booking, "Expected created booking object");
    assert.equal(chatBody.data.booking.customerName, "Budi Santoso");
    assert.equal(chatBody.data.booking.pickupHub, "KUTA_HUB");
    assert.equal(chatBody.data.booking.days, 3);

    // 3. Verify persistence on disk in bookings.json
    const diskRaw = await readFile(tempLedgerPath, "utf8");
    const diskJson = JSON.parse(diskRaw) as { bookings: Array<{ id: string; customerName: string }> };
    assert.equal(diskJson.bookings.length, 1);
    assert.equal(diskJson.bookings[0]?.id, chatBody.data.booking.id);

    // 4. Verify idempotent replay on duplicate Idempotency-Key + conflict protection on double booking
    const replayRes = await fetch(`${baseUrl}/api/v1/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": "test-two-way-kuta-001",
      },
      body: JSON.stringify({
        vehicleId: chatBody.data.booking.vehicleId,
        customerName: "Budi Santoso",
        days: 3,
      }),
    });
    assert.equal(replayRes.status, 200);

    const conflictRes = await fetch(`${baseUrl}/api/v1/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": "test-different-key-conflict",
      },
      body: JSON.stringify({
        vehicleId: chatBody.data.booking.vehicleId,
        customerName: "Dewi Lestari",
        startDate: chatBody.data.booking.startDate,
        days: 2,
      }),
    });
    assert.equal(conflictRes.status, 409);

    // 5. Verify two-way update flow (query MCP-A daily rate + persist add-on to MCP-B)
    const updateChatRes = await fetch(`${baseUrl}/api/v1/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: "test_session_1",
        message: `Tambahkan Surf Rack ke booking ${chatBody.data.booking.id}`,
      }),
    });
    assert.equal(updateChatRes.status, 200);
    const updateBody = (await updateChatRes.json()) as { data: ChatTurnResponse };
    assert.ok(
      updateBody.data.traces.some((t) => t.serverRole === "MCP-A" && t.toolOrUri === "get_vehicle_details"),
      "Expected MCP-A rate lookup during booking update",
    );
    assert.ok(
      updateBody.data.traces.some((t) => t.serverRole === "MCP-B" && t.toolOrUri === "update_booking"),
      "Expected MCP-B update_booking write",
    );
    assert.ok(updateBody.data.booking?.addons.includes("Surf Rack"));
  } finally {
    server.close();
    server.closeAllConnections();
    await pool.closeAll();
    await rm(tempDir, { recursive: true, force: true });
  }
});

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (!addr || typeof addr !== "object") {
        srv.close(() => reject(new Error("Unable to resolve ephemeral port")));
        return;
      }
      const { port } = addr;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

test("Gateway dev script boots and serves /api/v1/health when stdin is a pipe", async () => {
  const port = await getFreePort();
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const gatewayDir = path.resolve(currentDir, "../..");
  const child = spawn("npm", ["run", "dev"], {
    cwd: gatewayDir,
    env: { ...process.env, PORT: String(port) },
    stdio: ["pipe", "pipe", "pipe"],
    shell: process.platform === "win32",
  });

  let logs = "";
  child.stdout?.on("data", (d) => {
    logs += String(d);
  });
  child.stderr?.on("data", (d) => {
    logs += String(d);
  });

  try {
    const deadline = Date.now() + 20000;
    let healthy = false;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        throw new Error(`Gateway dev process exited early with code ${child.exitCode}\n${logs}`);
      }
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/v1/health`);
        if (res.status === 200) {
          const json = (await res.json()) as { data?: { status?: string } };
          if (json.data?.status === "healthy") {
            healthy = true;
            break;
          }
        }
      } catch {
        // Server still booting
      }
      await new Promise((r) => setTimeout(r, 400));
    }

    assert.ok(healthy, `Expected npm run dev in mcp-gateway to become healthy under piped stdin\n${logs}`);
  } finally {
    if (process.platform === "win32" && child.pid) {
      spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      child.kill("SIGTERM");
    }
  }
});
