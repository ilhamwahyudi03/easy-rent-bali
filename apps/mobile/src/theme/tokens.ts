export const COLORS = {
  bg: "#F7F5F0",
  surface: "#FFFFFF",
  surfaceAlt: "#EFECE4",
  ink: "#141B24",
  inkMuted: "#52606D",
  inkSubtle: "#7B8794",
  border: "#E2DDD3",
  primary: "#0F766E",
  primaryPressed: "#0D5C56",
  primarySoft: "#E6F4F1",
  accentWrite: "#B45309",
  accentWriteSoft: "#FEF3C7",
  success: "#15803D",
  successSoft: "#DCFCE7",
  danger: "#B91C1C",
  dangerSoft: "#FEE2E2",
  white: "#FFFFFF",
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const RADII = {
  sm: 6,
  md: 10,
  lg: 14,
  pill: 999,
} as const;

export function formatIdr(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

export function formatHubLabel(hub: string): string {
  return hub.replace("_HUB", "").replace(/_/g, " ");
}
