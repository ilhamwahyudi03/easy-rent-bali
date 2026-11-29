import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  makeBookingId,
  makeVehicleId,
  type BaliHub,
  type Booking,
  type BookingStatus,
} from "@easy-rent-bali/shared";

interface BookingsLedgerFile {
  bookings: Booking[];
}

const DAILY_ADDON_PRICES_IDR: Readonly<Record<string, number>> = {
  "child seat": 25000,
  "surf rack": 35000,
  "sni helmet": 15000,
  "helm": 15000,
  "gps": 20000,
  "phone mount": 10000,
  "portable wi-fi": 40000,
  "wifi": 40000,
};

const FLAT_ADDON_PRICES_IDR: Readonly<Record<string, number>> = {
  "full tank prepay": 150000,
};

export function calculateBookingTotalIdr(
  dailyRateIdr: number,
  days: number,
  addons: readonly string[],
): number {
  let dailyAddons = 0;
  let flatAddons = 0;

  for (const addon of addons) {
    const key = addon.trim().toLowerCase();
    if (key in DAILY_ADDON_PRICES_IDR) {
      dailyAddons += DAILY_ADDON_PRICES_IDR[key] ?? 0;
    } else if (key in FLAT_ADDON_PRICES_IDR) {
      flatAddons += FLAT_ADDON_PRICES_IDR[key] ?? 0;
    } else {
      dailyAddons += 20000;
    }
  }

  return (dailyRateIdr + dailyAddons) * days + flatAddons;
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const defaultLedgerPath = path.resolve(currentDir, "../data/bookings.json");

export class BookingLedgerError extends Error {
  public readonly code: "NOT_FOUND" | "CONFLICT" | "VALIDATION_ERROR";

  public constructor(
    code: "NOT_FOUND" | "CONFLICT" | "VALIDATION_ERROR",
    message: string,
  ) {
    super(message);
    this.code = code;
  }
}

export class BookingLedgerService {
  private readonly ledgerPath: string;
  private writeQueue: Promise<void> = Promise.resolve();

  public constructor(
    ledgerPath: string = process.env.BOOKING_LEDGER_PATH ?? defaultLedgerPath,
  ) {
    this.ledgerPath = ledgerPath;
  }

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.writeQueue.then(fn, fn);
    this.writeQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private async readLedger(): Promise<BookingsLedgerFile> {
    try {
      const raw = await readFile(this.ledgerPath, "utf8");
      const parsed = JSON.parse(raw) as BookingsLedgerFile;
      return { bookings: Array.isArray(parsed.bookings) ? parsed.bookings : [] };
    } catch {
      return { bookings: [] };
    }
  }

  private async writeLedgerAtomic(data: BookingsLedgerFile): Promise<void> {
    await mkdir(path.dirname(this.ledgerPath), { recursive: true });
    const tmpPath = `${this.ledgerPath}.${randomUUID()}.tmp`;
    await writeFile(tmpPath, JSON.stringify(data, null, 2), "utf8");
    await rename(tmpPath, this.ledgerPath);
  }

  public async listBookings(filters?: {
    status?: BookingStatus | undefined;
    customerName?: string | undefined;
  }): Promise<Booking[]> {
    const ledger = await this.readLedger();
    const customerQuery = filters?.customerName?.trim().toLowerCase();
    return ledger.bookings
      .filter((b) => {
        if (filters?.status && b.status !== filters.status) {
          return false;
        }
        if (customerQuery && !b.customerName.toLowerCase().includes(customerQuery)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public async createBooking(input: {
    idempotencyKey: string;
    vehicleId: string;
    vehicleModel: string;
    plate: string;
    dailyRateIdr: number;
    customerName: string;
    customerPhone?: string | null | undefined;
    pickupHub: BaliHub;
    startDate: string;
    days: number;
    addons: readonly string[];
    notes?: string | null | undefined;
  }): Promise<{ booking: Booking; idempotentReplay: boolean }> {
    return this.runSerialized(async () => {
      const ledger = await this.readLedger();

      const existingByKey = ledger.bookings.find(
        (b) => b.idempotencyKey === input.idempotencyKey,
      );
      if (existingByKey) {
        return { booking: existingByKey, idempotentReplay: true };
      }

      const activeConflict = ledger.bookings.find(
        (b) =>
          b.vehicleId === input.vehicleId &&
          (b.status === "confirmed" || b.status === "checked_out") &&
          b.startDate === input.startDate,
      );
      if (activeConflict) {
        throw new BookingLedgerError(
          "CONFLICT",
          `Vehicle ${input.vehicleId} already has an active reservation (${activeConflict.id}) on ${input.startDate}.`,
        );
      }

      const now = new Date().toISOString();
      const shortId = randomUUID().split("-")[0] ?? "0001";
      const newBooking: Booking = {
        id: makeBookingId(`erb_${shortId}`),
        idempotencyKey: input.idempotencyKey,
        vehicleId: makeVehicleId(input.vehicleId),
        vehicleModel: input.vehicleModel,
        plate: input.plate,
        customerName: input.customerName.trim(),
        customerPhone: input.customerPhone ?? null,
        pickupHub: input.pickupHub,
        startDate: input.startDate,
        days: input.days,
        addons: [...input.addons],
        totalPriceIdr: calculateBookingTotalIdr(
          input.dailyRateIdr,
          input.days,
          input.addons,
        ),
        status: "confirmed",
        notes: input.notes ?? null,
        createdAt: now,
        updatedAt: now,
      };

      ledger.bookings.push(newBooking);
      await this.writeLedgerAtomic(ledger);
      return { booking: newBooking, idempotentReplay: false };
    });
  }

  public async updateBooking(input: {
    bookingId: string;
    pickupHub?: BaliHub | undefined;
    days?: number | undefined;
    addons?: readonly string[] | undefined;
    status?: BookingStatus | undefined;
    notes?: string | null | undefined;
    dailyRateIdr?: number | undefined;
  }): Promise<Booking> {
    return this.runSerialized(async () => {
      const ledger = await this.readLedger();
      const idx = ledger.bookings.findIndex((b) => b.id === input.bookingId);
      if (idx === -1) {
        throw new BookingLedgerError(
          "NOT_FOUND",
          `Booking '${input.bookingId}' was not found in MCP-B ledger.`,
        );
      }

      const current = ledger.bookings[idx];
      if (!current) {
        throw new BookingLedgerError("NOT_FOUND", "Booking missing");
      }

      const nextDays = input.days ?? current.days;
      const nextAddons = input.addons ? [...input.addons] : [...current.addons];
      const inferredBaseRate =
        input.dailyRateIdr ??
        Math.max(100000, Math.round(current.totalPriceIdr / Math.max(1, current.days)));

      const shouldRecalculate =
        input.days !== undefined ||
        input.addons !== undefined ||
        input.dailyRateIdr !== undefined;

      const updated: Booking = {
        ...current,
        pickupHub: input.pickupHub ?? current.pickupHub,
        days: nextDays,
        addons: nextAddons,
        status: input.status ?? current.status,
        notes: input.notes !== undefined ? input.notes : current.notes,
        totalPriceIdr: shouldRecalculate
          ? calculateBookingTotalIdr(inferredBaseRate, nextDays, nextAddons)
          : current.totalPriceIdr,
        updatedAt: new Date().toISOString(),
      };

      ledger.bookings[idx] = updated;
      await this.writeLedgerAtomic(ledger);
      return updated;
    });
  }

  public async cancelBooking(input: {
    bookingId: string;
    reason?: string | undefined;
  }): Promise<Booking> {
    return this.runSerialized(async () => {
      const ledger = await this.readLedger();
      const idx = ledger.bookings.findIndex((b) => b.id === input.bookingId);
      if (idx === -1) {
        throw new BookingLedgerError(
          "NOT_FOUND",
          `Booking '${input.bookingId}' was not found in MCP-B ledger.`,
        );
      }

      const current = ledger.bookings[idx];
      if (!current) {
        throw new BookingLedgerError("NOT_FOUND", "Booking missing");
      }

      const reasonSuffix = input.reason ? `Cancelled: ${input.reason}` : "Cancelled via chatbot";
      const nextNotes = current.notes
        ? `${current.notes} | ${reasonSuffix}`
        : reasonSuffix;

      const cancelled: Booking = {
        ...current,
        status: "cancelled",
        notes: nextNotes,
        updatedAt: new Date().toISOString(),
      };

      ledger.bookings[idx] = cancelled;
      await this.writeLedgerAtomic(ledger);
      return cancelled;
    });
  }

  public async saveCustomerNote(input: {
    bookingId: string;
    note: string;
  }): Promise<Booking> {
    return this.runSerialized(async () => {
      const ledger = await this.readLedger();
      const idx = ledger.bookings.findIndex((b) => b.id === input.bookingId);
      if (idx === -1) {
        throw new BookingLedgerError(
          "NOT_FOUND",
          `Booking '${input.bookingId}' was not found in MCP-B ledger.`,
        );
      }

      const current = ledger.bookings[idx];
      if (!current) {
        throw new BookingLedgerError("NOT_FOUND", "Booking missing");
      }

      const updated: Booking = {
        ...current,
        notes: current.notes ? `${current.notes} | ${input.note}` : input.note,
        updatedAt: new Date().toISOString(),
      };

      ledger.bookings[idx] = updated;
      await this.writeLedgerAtomic(ledger);
      return updated;
    });
  }
}
