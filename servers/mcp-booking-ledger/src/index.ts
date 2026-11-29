import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { BaliHubSchema, BookingStatusSchema } from "@easy-rent-bali/shared";
import { z } from "zod";
import { BookingLedgerError, BookingLedgerService } from "./ledger-service.js";

const ledgerService = new BookingLedgerService();

const server = new McpServer({
  name: "easy-rent-bali-booking-ledger",
  version: "1.0.0",
});

server.tool(
  "create_booking",
  "Create and persist a new Easy Rent Bali reservation to disk with strict idempotency deduplication.",
  {
    idempotencyKey: z.string().trim().min(4).max(100),
    vehicleId: z.string().trim().min(3).max(40),
    vehicleModel: z.string().trim().min(2).max(80),
    plate: z.string().trim().min(3).max(20),
    dailyRateIdr: z.number().int().positive(),
    customerName: z.string().trim().min(2).max(80),
    customerPhone: z.string().trim().max(30).nullable().optional(),
    pickupHub: BaliHubSchema,
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    days: z.number().int().min(1).max(60),
    addons: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
    notes: z.string().trim().max(300).nullable().optional(),
  },
  async (args) => {
    try {
      const result = await ledgerService.createBooking({
        ...args,
        addons: args.addons ?? [],
      });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              source: "MCP-B:easy-rent-bali-booking-ledger",
              persisted: true,
              ...result,
            }),
          },
        ],
      };
    } catch (error: unknown) {
      const code = error instanceof BookingLedgerError ? error.code : "INTERNAL_ERROR";
      const message = error instanceof Error ? error.message : "Unknown booking error";
      return {
        isError: true,
        content: [{ type: "text", text: JSON.stringify({ code, error: message }) }],
      };
    }
  },
);

server.tool(
  "update_booking",
  "Modify and persist changes (pickupHub, days, addons, status, or notes) on an existing reservation.",
  {
    bookingId: z.string().trim().min(4).max(50),
    pickupHub: BaliHubSchema.optional(),
    days: z.number().int().min(1).max(60).optional(),
    addons: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
    status: BookingStatusSchema.optional(),
    notes: z.string().trim().max(300).nullable().optional(),
    dailyRateIdr: z.number().int().positive().optional(),
  },
  async (args) => {
    try {
      const booking = await ledgerService.updateBooking(args);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              source: "MCP-B:easy-rent-bali-booking-ledger",
              persisted: true,
              booking,
            }),
          },
        ],
      };
    } catch (error: unknown) {
      const code = error instanceof BookingLedgerError ? error.code : "INTERNAL_ERROR";
      const message = error instanceof Error ? error.message : "Unknown update error";
      return {
        isError: true,
        content: [{ type: "text", text: JSON.stringify({ code, error: message }) }],
      };
    }
  },
);

server.tool(
  "cancel_booking",
  "Cancel an existing reservation and persist the cancelled state to the booking ledger.",
  {
    bookingId: z.string().trim().min(4).max(50),
    reason: z.string().trim().max(200).optional(),
  },
  async (args) => {
    try {
      const booking = await ledgerService.cancelBooking(args);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              source: "MCP-B:easy-rent-bali-booking-ledger",
              persisted: true,
              booking,
            }),
          },
        ],
      };
    } catch (error: unknown) {
      const code = error instanceof BookingLedgerError ? error.code : "INTERNAL_ERROR";
      const message = error instanceof Error ? error.message : "Unknown cancel error";
      return {
        isError: true,
        content: [{ type: "text", text: JSON.stringify({ code, error: message }) }],
      };
    }
  },
);

server.tool(
  "list_bookings",
  "List persisted Easy Rent Bali bookings stored in the MCP-B ledger.",
  {
    status: BookingStatusSchema.optional(),
    customerName: z.string().trim().max(80).optional(),
  },
  async (args) => {
    const bookings = await ledgerService.listBookings(args);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            source: "MCP-B:easy-rent-bali-booking-ledger",
            count: bookings.length,
            bookings,
          }),
        },
      ],
    };
  },
);

server.tool(
  "save_customer_note",
  "Append and persist a customer preference or delivery note to a booking record.",
  {
    bookingId: z.string().trim().min(4).max(50),
    note: z.string().trim().min(1).max(300),
  },
  async (args) => {
    try {
      const booking = await ledgerService.saveCustomerNote(args);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              source: "MCP-B:easy-rent-bali-booking-ledger",
              persisted: true,
              booking,
            }),
          },
        ],
      };
    } catch (error: unknown) {
      const code = error instanceof BookingLedgerError ? error.code : "INTERNAL_ERROR";
      const message = error instanceof Error ? error.message : "Unknown note error";
      return {
        isError: true,
        content: [{ type: "text", text: JSON.stringify({ code, error: message }) }],
      };
    }
  },
);

server.resource(
  "booking-ledger",
  "ledger://bali/bookings",
  async (uri) => {
    const bookings = await ledgerService.listBookings();
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(bookings, null, 2),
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
  console.error("[mcp-booking-ledger] Fatal startup error:", error);
  process.exit(1);
});
