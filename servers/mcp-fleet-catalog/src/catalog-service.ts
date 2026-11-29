import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BALI_HUBS,
  type BaliHub,
  type RentalPolicy,
  type Vehicle,
  type VehicleCategory,
} from "@easy-rent-bali/shared";

interface FleetCatalogFile {
  readonly policies: RentalPolicy;
  readonly vehicles: readonly Vehicle[];
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const defaultCatalogPath = path.resolve(currentDir, "../data/fleet_catalog.json");

export class FleetCatalogService {
  private readonly dataPath: string;

  public constructor(dataPath: string = process.env.FLEET_CATALOG_PATH ?? defaultCatalogPath) {
    this.dataPath = dataPath;
  }

  private async loadCatalog(): Promise<FleetCatalogFile> {
    const raw = await readFile(this.dataPath, "utf8");
    return JSON.parse(raw) as FleetCatalogFile;
  }

  public async searchVehicles(filters: {
    hub?: BaliHub | undefined;
    category?: VehicleCategory | undefined;
    maxPriceIdr?: number | undefined;
    minSeats?: number | undefined;
    onlyAvailable?: boolean | undefined;
    query?: string | undefined;
  }): Promise<Vehicle[]> {
    const catalog = await this.loadCatalog();
    const q = filters.query?.trim().toLowerCase();

    return catalog.vehicles
      .filter((vehicle) => {
        if (filters.onlyAvailable !== false && vehicle.status !== "available") {
          return false;
        }
        if (filters.hub && vehicle.hub !== filters.hub) {
          return false;
        }
        if (filters.category && vehicle.category !== filters.category) {
          return false;
        }
        if (filters.maxPriceIdr !== undefined && vehicle.dailyRateIdr > filters.maxPriceIdr) {
          return false;
        }
        if (filters.minSeats !== undefined && vehicle.seats < filters.minSeats) {
          return false;
        }
        if (q && q.length > 0) {
          const haystack = `${vehicle.model} ${vehicle.plate} ${vehicle.category} ${vehicle.hub} ${vehicle.features.join(" ")}`.toLowerCase();
          if (!haystack.includes(q)) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => a.dailyRateIdr - b.dailyRateIdr);
  }

  public async getVehicleDetails(vehicleId: string): Promise<Vehicle | null> {
    const catalog = await this.loadCatalog();
    return catalog.vehicles.find((v) => v.id === vehicleId) ?? null;
  }

  public async checkAvailability(params: {
    vehicleId: string;
    startDate: string;
    days: number;
  }): Promise<{
    available: boolean;
    reason: string;
    vehicle: Vehicle | null;
    estimatedBaseTotalIdr: number;
  }> {
    const vehicle = await this.getVehicleDetails(params.vehicleId);
    if (!vehicle) {
      return {
        available: false,
        reason: `Vehicle '${params.vehicleId}' was not found in Bali fleet catalog.`,
        vehicle: null,
        estimatedBaseTotalIdr: 0,
      };
    }

    if (vehicle.status !== "available") {
      return {
        available: false,
        reason: `Vehicle ${vehicle.model} (${vehicle.plate}) is currently '${vehicle.status}'.`,
        vehicle,
        estimatedBaseTotalIdr: 0,
      };
    }

    return {
      available: true,
      reason: `Vehicle ${vehicle.model} at ${vehicle.hub} is available for ${params.days} day(s) starting ${params.startDate}.`,
      vehicle,
      estimatedBaseTotalIdr: vehicle.dailyRateIdr * params.days,
    };
  }

  public async getRentalPolicies(): Promise<{
    policies: RentalPolicy;
    hubs: readonly BaliHub[];
  }> {
    const catalog = await this.loadCatalog();
    return {
      policies: catalog.policies,
      hubs: BALI_HUBS,
    };
  }
}
