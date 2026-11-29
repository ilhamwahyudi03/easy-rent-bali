import { existsSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type {
  McpOperationType,
  McpResourceDescriptor,
  McpServerHealth,
  McpServerRole,
  McpToolDescriptor,
  McpTraceEvent,
} from "@easy-rent-bali/shared";

interface ManagedMcpClient {
  readonly role: McpServerRole;
  readonly name: string;
  readonly serverDir: string;
  client: Client | null;
  transport: StdioClientTransport | null;
  tools: McpToolDescriptor[];
  resources: McpResourceDescriptor[];
}

export interface McpPoolOptions {
  fleetCatalogPath?: string;
  bookingLedgerPath?: string;
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(currentDir, "../../..");

function buildCleanEnv(extra: Record<string, string | undefined>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined) {
      result[k] = v;
    }
  }
  for (const [k, v] of Object.entries(extra)) {
    if (v !== undefined) {
      result[k] = v;
    }
  }
  return result;
}

function resolveServerEntry(serverDir: string): { command: string; args: string[] } {
  const distEntry = path.join(serverDir, "dist", "index.js");
  if (existsSync(distEntry)) {
    return { command: process.execPath, args: [distEntry] };
  }
  const srcEntry = path.join(serverDir, "src", "index.ts");
  const tsxCli = path.join(repoRoot, "node_modules", "tsx", "dist", "cli.mjs");
  return { command: process.execPath, args: [tsxCli, srcEntry] };
}

export class McpClientPool {
  private readonly servers: Record<McpServerRole, ManagedMcpClient>;
  private readonly options: McpPoolOptions;
  private readonly traceHistory: McpTraceEvent[] = [];

  public constructor(options: McpPoolOptions = {}) {
    this.options = options;
    this.servers = {
      "MCP-A": {
        role: "MCP-A",
        name: "easy-rent-bali-fleet-catalog",
        serverDir: path.join(repoRoot, "servers", "mcp-fleet-catalog"),
        client: null,
        transport: null,
        tools: [],
        resources: [],
      },
      "MCP-B": {
        role: "MCP-B",
        name: "easy-rent-bali-booking-ledger",
        serverDir: path.join(repoRoot, "servers", "mcp-booking-ledger"),
        client: null,
        transport: null,
        tools: [],
        resources: [],
      },
    };
  }

  public async connectAll(): Promise<void> {
    await Promise.all([this.connectOne("MCP-A"), this.connectOne("MCP-B")]);
  }

  private async connectOne(role: McpServerRole): Promise<void> {
    const entry = this.servers[role];
    if (entry.client) {
      return;
    }

    const { command, args } = resolveServerEntry(entry.serverDir);
    const env = buildCleanEnv({
      FLEET_CATALOG_PATH: this.options.fleetCatalogPath,
      BOOKING_LEDGER_PATH: this.options.bookingLedgerPath,
    });

    const transport = new StdioClientTransport({
      command,
      args,
      cwd: entry.serverDir,
      env,
      stderr: "pipe",
    });

    const client = new Client(
      { name: "easy-rent-bali-gateway", version: "1.0.0" },
      { capabilities: {} },
    );

    await client.connect(transport);

    const [toolsRes, resourcesRes] = await Promise.all([
      client.listTools(),
      client.listResources(),
    ]);

    entry.client = client;
    entry.transport = transport;
    entry.tools = toolsRes.tools.map((t) => ({
      serverRole: role,
      serverName: entry.name,
      name: t.name,
      description: t.description ?? "",
      inputSchema: (t.inputSchema as Record<string, unknown>) ?? {},
    }));
    entry.resources = resourcesRes.resources.map((r) => ({
      serverRole: role,
      serverName: entry.name,
      uri: r.uri,
      name: r.name,
      description: r.description ?? "",
    }));
  }

  public async closeAll(): Promise<void> {
    await Promise.all(
      (Object.keys(this.servers) as McpServerRole[]).map(async (role) => {
        const entry = this.servers[role];
        if (entry.client) {
          try {
            await entry.client.close();
          } catch {
            // Ignore shutdown errors on already closed stdio channels
          }
          entry.client = null;
          entry.transport = null;
        }
      }),
    );
  }

  private recordTrace(trace: McpTraceEvent, turnTraces?: McpTraceEvent[]): void {
    this.traceHistory.unshift(trace);
    if (this.traceHistory.length > 100) {
      this.traceHistory.length = 100;
    }
    if (turnTraces) {
      turnTraces.push(trace);
    }
  }

  public async callTool<TResponse = Record<string, unknown>>(
    serverRole: McpServerRole,
    toolName: string,
    args: Record<string, unknown>,
    operation: McpOperationType,
    turnTraces?: McpTraceEvent[],
  ): Promise<TResponse> {
    const entry = this.servers[serverRole];
    if (!entry.client) {
      await this.connectOne(serverRole);
    }
    const client = entry.client;
    if (!client) {
      throw new Error(`MCP server ${serverRole} (${entry.name}) is not connected.`);
    }

    const startedAt = Date.now();
    try {
      const result = await client.callTool({
        name: toolName,
        arguments: args,
      });

      const contentArray = Array.isArray(result.content) ? result.content : [];
      const firstTextItem = contentArray.find(
        (item): item is { type: "text"; text: string } =>
          typeof item === "object" &&
          item !== null &&
          "type" in item &&
          item.type === "text" &&
          "text" in item &&
          typeof item.text === "string",
      );

      const rawText = firstTextItem?.text ?? "{}";
      const parsed = JSON.parse(rawText) as TResponse & {
        error?: string;
        code?: string;
      };

      const isErr = Boolean(result.isError);
      const durationMs = Date.now() - startedAt;

      this.recordTrace(
        {
          id: randomUUID(),
          serverRole,
          serverName: entry.name,
          operation,
          method: "tools/call",
          toolOrUri: toolName,
          input: args,
          outputPreview: rawText.slice(0, 320),
          success: !isErr,
          durationMs,
          timestamp: new Date().toISOString(),
        },
        turnTraces,
      );

      if (isErr) {
        const err = new Error(parsed.error ?? `MCP tool '${toolName}' returned an error.`);
        (err as Error & { mcpCode?: string }).mcpCode = parsed.code ?? "MCP_TOOL_ERROR";
        throw err;
      }

      return parsed;
    } catch (error: unknown) {
      const durationMs = Date.now() - startedAt;
      const message = error instanceof Error ? error.message : String(error);
      const alreadyRecorded =
        turnTraces?.some((t) => t.toolOrUri === toolName && !t.success && t.durationMs >= 0) ??
        false;

      if (!alreadyRecorded) {
        this.recordTrace(
          {
            id: randomUUID(),
            serverRole,
            serverName: entry.name,
            operation,
            method: "tools/call",
            toolOrUri: toolName,
            input: args,
            outputPreview: message.slice(0, 320),
            success: false,
            durationMs,
            timestamp: new Date().toISOString(),
          },
          turnTraces,
        );
      }
      throw error;
    }
  }

  public async readResource(
    serverRole: McpServerRole,
    uri: string,
    turnTraces?: McpTraceEvent[],
  ): Promise<string> {
    const entry = this.servers[serverRole];
    if (!entry.client) {
      await this.connectOne(serverRole);
    }
    const client = entry.client;
    if (!client) {
      throw new Error(`MCP server ${serverRole} (${entry.name}) is not connected.`);
    }

    const startedAt = Date.now();
    const res = await client.readResource({ uri });
    const first = res.contents[0];
    const text = first && "text" in first && typeof first.text === "string" ? first.text : "";

    this.recordTrace(
      {
        id: randomUUID(),
        serverRole,
        serverName: entry.name,
        operation: "READ",
        method: "resources/read",
        toolOrUri: uri,
        input: { uri },
        outputPreview: text.slice(0, 320),
        success: true,
        durationMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
      },
      turnTraces,
    );

    return text;
  }

  public getHealth(): McpServerHealth[] {
    return (["MCP-A", "MCP-B"] as const).map((role) => {
      const entry = this.servers[role];
      return {
        role: entry.role,
        name: entry.name,
        transport: "stdio",
        connected: entry.client !== null,
        toolCount: entry.tools.length,
        resourceCount: entry.resources.length,
      };
    });
  }

  public getAllTools(): McpToolDescriptor[] {
    return [...this.servers["MCP-A"].tools, ...this.servers["MCP-B"].tools];
  }

  public getAllResources(): McpResourceDescriptor[] {
    return [...this.servers["MCP-A"].resources, ...this.servers["MCP-B"].resources];
  }

  public getTraceHistory(): McpTraceEvent[] {
    return [...this.traceHistory];
  }
}
