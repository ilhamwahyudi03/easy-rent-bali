import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS, RADII, SPACING, formatHubLabel, formatIdr } from "../theme/tokens";
import type { Booking } from "../types/contracts";

interface BookingCardProps {
  readonly booking: Booking;
  readonly onAddSurfRack?: (booking: Booking) => void;
  readonly onCancel?: (booking: Booking) => void;
  readonly busy?: boolean;
}

export function BookingCard({
  booking,
  onAddSurfRack,
  onCancel,
  busy = false,
}: BookingCardProps): React.JSX.Element {
  const isCancelled = booking.status === "cancelled";

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.titleCol}>
          <Text style={styles.bookingId}>{booking.id}</Text>
          <Text style={styles.vehicleTitle}>{booking.vehicleModel}</Text>
        </View>
        <View
          style={[
            styles.badge,
            isCancelled ? styles.badgeCancelled : styles.badgeConfirmed,
          ]}
        >
          <Text
            style={[
              styles.badgeText,
              isCancelled ? styles.badgeCancelledText : styles.badgeConfirmedText,
            ]}
          >
            {booking.status.toUpperCase()}
          </Text>
        </View>
      </View>

      <View style={styles.infoGrid}>
        <Text style={styles.infoLine}>
          Pelanggan: <Text style={styles.infoStrong}>{booking.customerName}</Text>
        </Text>
        <Text style={styles.infoLine}>
          Lokasi & Durasi:{" "}
          <Text style={styles.infoStrong}>
            {formatHubLabel(booking.pickupHub)} · {booking.startDate} ({booking.days} hari)
          </Text>
        </Text>
        <Text style={styles.infoLine}>
          Plat: <Text style={styles.infoStrong}>{booking.plate}</Text>
        </Text>
        {booking.addons.length > 0 && (
          <Text style={styles.infoLine}>
            Add-ons: <Text style={styles.infoStrong}>{booking.addons.join(", ")}</Text>
          </Text>
        )}
        {booking.notes && (
          <Text style={styles.noteLine} numberOfLines={2}>
            Catatan: {booking.notes}
          </Text>
        )}
      </View>

      <View style={styles.bottomRow}>
        <View>
          <Text style={styles.totalValue}>{formatIdr(booking.totalPriceIdr)}</Text>
          <Text style={styles.persistedHint}>Persisted via MCP-B Ledger</Text>
        </View>

        {!isCancelled && (onAddSurfRack || onCancel) && (
          <View style={styles.actionsRow}>
            {onAddSurfRack && !booking.addons.includes("Surf Rack") && (
              <Pressable
                disabled={busy}
                onPress={() => onAddSurfRack(booking)}
                style={({ pressed }) => [
                  styles.secondaryBtn,
                  pressed && styles.btnPressed,
                  busy && styles.btnDisabled,
                ]}
              >
                <Text style={styles.secondaryBtnText}>+ Surf Rack</Text>
              </Pressable>
            )}
            {onCancel && (
              <Pressable
                disabled={busy}
                onPress={() => onCancel(booking)}
                style={({ pressed }) => [
                  styles.dangerBtn,
                  pressed && styles.btnPressed,
                  busy && styles.btnDisabled,
                ]}
              >
                <Text style={styles.dangerBtnText}>Batalkan</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: SPACING.sm,
  },
  titleCol: {
    flex: 1,
    gap: 2,
  },
  bookingId: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.accentWrite,
    fontFamily: "monospace",
  },
  vehicleTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.ink,
  },
  badge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADII.sm,
  },
  badgeConfirmed: {
    backgroundColor: COLORS.successSoft,
  },
  badgeCancelled: {
    backgroundColor: COLORS.dangerSoft,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  badgeConfirmedText: {
    color: COLORS.success,
  },
  badgeCancelledText: {
    color: COLORS.danger,
  },
  infoGrid: {
    gap: 4,
    paddingVertical: SPACING.xs,
  },
  infoLine: {
    fontSize: 13,
    color: COLORS.inkMuted,
  },
  infoStrong: {
    color: COLORS.ink,
    fontWeight: "600",
  },
  noteLine: {
    fontSize: 12,
    color: COLORS.inkSubtle,
    fontStyle: "italic",
  },
  bottomRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.sm,
    gap: SPACING.sm,
  },
  totalValue: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.ink,
    fontVariant: ["tabular-nums"],
  },
  persistedHint: {
    fontSize: 11,
    color: COLORS.accentWrite,
    fontWeight: "600",
  },
  actionsRow: {
    flexDirection: "row",
    gap: SPACING.xs,
  },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: COLORS.primary,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADII.sm,
  },
  secondaryBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.primary,
  },
  dangerBtn: {
    borderWidth: 1,
    borderColor: COLORS.danger,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADII.sm,
  },
  dangerBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.danger,
  },
  btnPressed: {
    opacity: 0.72,
  },
  btnDisabled: {
    opacity: 0.45,
  },
});
