import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS, RADII, SPACING, formatHubLabel, formatIdr } from "../theme/tokens";
import type { Vehicle } from "../types/contracts";

interface VehicleCardProps {
  readonly vehicle: Vehicle;
  readonly onQuickBook?: (vehicle: Vehicle) => void;
  readonly compact?: boolean;
}

export function VehicleCard({
  vehicle,
  onQuickBook,
  compact = false,
}: VehicleCardProps): React.JSX.Element {
  const isAvailable = vehicle.status === "available";

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleBlock}>
          <Text style={styles.modelText}>{vehicle.model}</Text>
          <Text style={styles.metaText}>
            {vehicle.plate} · {formatHubLabel(vehicle.hub)} · {vehicle.seats} Kursi ·{" "}
            {vehicle.transmission}
          </Text>
        </View>
        <View
          style={[
            styles.statusBadge,
            isAvailable ? styles.statusAvailable : styles.statusRented,
          ]}
        >
          <Text
            style={[
              styles.statusText,
              isAvailable ? styles.statusAvailableText : styles.statusRentedText,
            ]}
          >
            {vehicle.status.toUpperCase()}
          </Text>
        </View>
      </View>

      {!compact && vehicle.features.length > 0 && (
        <View style={styles.featuresRow}>
          {vehicle.features.slice(0, 3).map((feat) => (
            <View key={feat} style={styles.featureChip}>
              <Text style={styles.featureText}>{feat}</Text>
            </View>
          ))}
        </View>
      )}

      <View style={styles.footerRow}>
        <View>
          <Text style={styles.priceText}>{formatIdr(vehicle.dailyRateIdr)}</Text>
          <Text style={styles.perDayText}>per hari · Fuel {vehicle.fuelPercent}%</Text>
        </View>
        {onQuickBook && isAvailable && (
          <Pressable
            onPress={() => onQuickBook(vehicle)}
            style={({ pressed }) => [styles.bookButton, pressed && styles.bookButtonPressed]}
            accessibilityRole="button"
            accessibilityLabel={`Pesan ${vehicle.model}`}
          >
            <Text style={styles.bookButtonText}>Pesan via MCP-B</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.bg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: SPACING.sm,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  modelText: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.ink,
  },
  metaText: {
    fontSize: 12,
    color: COLORS.inkMuted,
  },
  statusBadge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADII.sm,
  },
  statusAvailable: {
    backgroundColor: COLORS.successSoft,
  },
  statusRented: {
    backgroundColor: COLORS.surfaceAlt,
  },
  statusText: {
    fontSize: 10,
    fontWeight: "700",
  },
  statusAvailableText: {
    color: COLORS.success,
  },
  statusRentedText: {
    color: COLORS.inkMuted,
  },
  featuresRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.xs,
  },
  featureChip: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADII.sm,
  },
  featureText: {
    fontSize: 11,
    color: COLORS.inkMuted,
  },
  footerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  priceText: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.primary,
    fontVariant: ["tabular-nums"],
  },
  perDayText: {
    fontSize: 11,
    color: COLORS.inkSubtle,
    fontVariant: ["tabular-nums"],
  },
  bookButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.md,
  },
  bookButtonPressed: {
    backgroundColor: COLORS.primaryPressed,
    transform: [{ scale: 0.98 }],
  },
  bookButtonText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.white,
  },
});
