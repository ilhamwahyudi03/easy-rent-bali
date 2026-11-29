import { z } from "zod";
import {
  BALI_HUBS,
  BOOKING_STATUSES,
  VEHICLE_CATEGORIES,
  VEHICLE_STATUSES,
} from "./types.js";

export const BaliHubSchema = z.enum(BALI_HUBS);
export const VehicleCategorySchema = z.enum(VEHICLE_CATEGORIES);
export const VehicleStatusSchema = z.enum(VEHICLE_STATUSES);
export const BookingStatusSchema = z.enum(BOOKING_STATUSES);

export const SearchVehiclesInputSchema = z.object({
  hub: BaliHubSchema.optional(),
  category: VehicleCategorySchema.optional(),
  maxPriceIdr: z.number().int().positive().optional(),
  minSeats: z.number().int().min(1).max(12).optional(),
  onlyAvailable: z.boolean().optional().default(true),
  query: z.string().trim().max(80).optional(),
});

export const GetVehicleDetailsInputSchema = z.object({
  vehicleId: z.string().trim().min(3).max(40),
});

export const CheckAvailabilityInputSchema = z.object({
  vehicleId: z.string().trim().min(3).max(40),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  days: z.number().int().min(1).max(60),
});

export const CreateBookingInputSchema = z.object({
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
  addons: z.array(z.string().trim().min(1).max(40)).max(10).optional().default([]),
  notes: z.string().trim().max(300).nullable().optional(),
});

export const UpdateBookingInputSchema = z.object({
  bookingId: z.string().trim().min(4).max(50),
  pickupHub: BaliHubSchema.optional(),
  days: z.number().int().min(1).max(60).optional(),
  addons: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  status: BookingStatusSchema.optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  dailyRateIdr: z.number().int().positive().optional(),
});

export const CancelBookingInputSchema = z.object({
  bookingId: z.string().trim().min(4).max(50),
  reason: z.string().trim().max(200).optional(),
});

export const ListBookingsInputSchema = z.object({
  status: BookingStatusSchema.optional(),
  customerName: z.string().trim().max(80).optional(),
});

export const SaveCustomerNoteInputSchema = z.object({
  bookingId: z.string().trim().min(4).max(50),
  note: z.string().trim().min(1).max(300),
});

export const ChatRequestSchema = z.object({
  sessionId: z.string().trim().min(2).max(80),
  message: z.string().trim().min(1).max(1500),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(2000),
      }),
    )
    .max(20)
    .optional()
    .default([]),
});

export const HttpCreateBookingSchema = z.object({
  vehicleId: z.string().trim().min(3).max(40),
  customerName: z.string().trim().min(2).max(80),
  customerPhone: z.string().trim().max(30).nullable().optional(),
  pickupHub: BaliHubSchema.optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  days: z.number().int().min(1).max(60).default(1),
  addons: z.array(z.string().trim().min(1).max(40)).max(10).optional().default([]),
  notes: z.string().trim().max(300).nullable().optional(),
});

export const HttpUpdateBookingSchema = z.object({
  pickupHub: BaliHubSchema.optional(),
  days: z.number().int().min(1).max(60).optional(),
  addons: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  status: BookingStatusSchema.optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});
