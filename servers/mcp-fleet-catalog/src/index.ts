import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  BaliHubSchema,
  VehicleCategorySchema,
} from "@easy-rent-bali/shared";
import { z } from "zod";
import { FleetCatalogService } from "./catalog-service.js";

const catalogService = new FleetCatalogService();

const server = new McpServer({
  name: "easy-rent-bali-fleet-catalog",
  version: "1.0.0",
});

server.tool(
  "search_vehicles",
  "Query available Easy Rent Bali rental vehicles by Bali hub, vehicle category, maximum daily rate (IDR), minimum seats, or keyword.",
  {
    hub: BaliHubSchema.optional(),
    category: VehicleCategorySchema.optional(),
    maxPriceIdr: z.number().int().positive().optional(),
    minSeats: z.number().int().min(1).max(12).optional(),
    onlyAvailable: z.boolean().optional(),
    query: z.string().trim().max(80).optional(),
  },
  async (args) => {
    const vehicles = await catalogService.searchVehicles(args);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            source: "MCP-A:easy-rent-bali-fleet-catalog",
            count: vehicles.length,
            vehicles,
          }),
        },
      ],
    };
  },
);

server.tool(
  "get_vehicle_details",
  "Retrieve full specifications, hub location, telemetry, and daily rate of a specific Easy Rent Bali vehicle.",
  {
    vehicleId: z.string().trim().min(3).max(40),
  },
  async ({ vehicleId }) => {
    const vehicle = await catalogService.getVehicleDetails(vehicleId);
    if (!vehicle) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: JSON.stringify({
              error: `Vehicle '${vehicleId}' not found in MCP-A catalog.`,
            }),
          },
        ],
      };
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            source: "MCP-A:easy-rent-bali-fleet-catalog",
            vehicle,
          }),
        },
      ],
    };
  },
);

server.tool(
  "check_availability",
  "Verify whether a vehicle in the Bali fleet is available for a given start date and duration, and compute the base rental quote.",
  {
    vehicleId: z.string().trim().min(3).max(40),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    days: z.number().int().min(1).max(60),
  },
  async (args) => {
    const result = await catalogService.checkAvailability(args);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            source: "MCP-A:easy-rent-bali-fleet-catalog",
            ...result,
          }),
        },
      ],
    };
  },
);

server.tool(
  "get_rental_policies",
  "Query Easy Rent Bali rental requirements, deposit, insurance coverage, and free delivery zones.",
  {},
  async () => {
    const result = await catalogService.getRentalPolicies();
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            source: "MCP-A:easy-rent-bali-fleet-catalog",
            ...result,
          }),
        },
      ],
    };
  },
);

server.resource(
  "fleet-catalog",
  "fleet://bali/catalog",
  async (uri) => {
    const vehicles = await catalogService.searchVehicles({ onlyAvailable: false });
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(vehicles, null, 2),
        },
      ],
    };
  },
);

server.resource(
  "fleet-hubs",
  "fleet://bali/hubs",
  async (uri) => {
    const { hubs, policies } = await catalogService.getRentalPolicies();
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify({ hubs, freeDeliveryZones: policies.freeDeliveryZones }, null, 2),
        },
      ],
    };
  },
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error: unknown) => {
  console.error("[mcp-fleet-catalog] Fatal startup error:", error);
  process.exit(1);
});
