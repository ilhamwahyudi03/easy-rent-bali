import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { GatewayApi } from "../config/api";
import { COLORS, RADII, SPACING } from "../theme/tokens";
import type { Booking, Vehicle } from "../types/contracts";
import { BookingCard } from "../components/BookingCard";
import { VehicleCard } from "../components/VehicleCard";

interface LedgerScreenProps {
  readonly gatewayUrl: string;
  readonly refreshSignal: number;
  readonly onGoToChatWithPrompt: (prompt: string) => void;
}

type Segment = "bookings" | "fleet";

export function LedgerScreen({
  gatewayUrl,
  refreshSignal,
  onGoToChatWithPrompt,
}: LedgerScreenProps): React.JSX.Element {
  const [segment, setSegment] = useState<Segment>("bookings");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [mutatingId, setMutatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [bList, vList] = await Promise.all([
        GatewayApi.listBookings(gatewayUrl),
        GatewayApi.listVehicles(gatewayUrl),
      ]);
      setBookings(bList);
      setVehicles(vList);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat data MCP-A dan MCP-B.",
      );
    } finally {
      setLoading(false);
    }
  }, [gatewayUrl]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshSignal]);

  const handleAddSurfRack = async (booking: Booking): Promise<void> => {
    setMutatingId(booking.id);
    try {
      const updated = await GatewayApi.addBookingAddon(gatewayUrl, booking, "Surf Rack");
      setBookings((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal menambah Surf Rack via MCP-B.");
    } finally {
      setMutatingId(null);
    }
  };

  const handleCancel = async (booking: Booking): Promise<void> => {
    setMutatingId(booking.id);
    try {
      const cancelled = await GatewayApi.cancelBooking(gatewayUrl, booking.id);
      setBookings((prev) => prev.map((b) => (b.id === cancelled.id ? cancelled : b)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal membatalkan booking via MCP-B.");
    } finally {
      setMutatingId(null);
    }
  };

  return (
    <View style={styles.root}>
      <View style={styles.segmentWrap}>
        <Pressable
          onPress={() => setSegment("bookings")}
          style={[styles.segmentBtn, segment === "bookings" && styles.segmentActive]}
        >
          <Text
            style={[
              styles.segmentText,
              segment === "bookings" && styles.segmentTextActive,
            ]}
          >
            MCP-B Bookings ({bookings.length})
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setSegment("fleet")}
          style={[styles.segmentBtn, segment === "fleet" && styles.segmentActive]}
        >
          <Text
            style={[styles.segmentText, segment === "fleet" && styles.segmentTextActive]}
          >
            MCP-A Fleet ({vehicles.length})
          </Text>
        </Pressable>
      </View>

      {error && (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable onPress={() => void loadData()} style={styles.retryBtn}>
            <Text style={styles.retryText}>Coba Lagi</Text>
          </Pressable>
        </View>
      )}

      {loading && bookings.length === 0 && vehicles.length === 0 ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.stateLabel}>Sinkronisasi data dari MCP-A & MCP-B...</Text>
        </View>
      ) : segment === "bookings" ? (
        bookings.length === 0 ? (
          <View style={styles.centerState}>
            <Text style={styles.emptyTitle}>Belum Ada Booking di MCP-B</Text>
            <Text style={styles.stateLabel}>
              Buat reservasi melalui Concierge untuk menguji persistensi ke disk.
            </Text>
            <Pressable
              onPress={() =>
                onGoToChatWithPrompt(
                  "Carikan MPV di Kuta di bawah 500rb untuk 3 hari lalu booking atas nama Budi Santoso",
                )
              }
              style={styles.ctaBtn}
            >
              <Text style={styles.ctaBtnText}>Buat Booking Pertama</Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            data={bookings}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl refreshing={loading} onRefresh={() => void loadData()} />
            }
            renderItem={({ item }) => (
              <BookingCard
                booking={item}
                busy={mutatingId === item.id}
                onAddSurfRack={(b) => void handleAddSurfRack(b)}
                onCancel={(b) => void handleCancel(b)}
              />
            )}
          />
        )
      ) : (
        <FlatList
          data={vehicles}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={() => void loadData()} />
          }
          renderItem={({ item }) => (
            <VehicleCard
              vehicle={item}
              onQuickBook={(v) =>
                onGoToChatWithPrompt(
                  `Booking ${v.model} di ${v.hub.replace("_HUB", "")} 2 hari atas nama Tamu Bali`,
                )
              }
            />
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  segmentWrap: {
    flexDirection: "row",
    margin: SPACING.md,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADII.md,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADII.sm,
    alignItems: "center",
  },
  segmentActive: {
    backgroundColor: COLORS.surface,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.inkMuted,
  },
  segmentTextActive: {
    color: COLORS.primary,
    fontWeight: "700",
  },
  listContent: {
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.xl,
    gap: SPACING.md,
  },
  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.xl,
    gap: SPACING.sm,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: COLORS.ink,
  },
  stateLabel: {
    fontSize: 14,
    color: COLORS.inkMuted,
    textAlign: "center",
  },
  ctaBtn: {
    marginTop: SPACING.sm,
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 12,
    borderRadius: RADII.md,
  },
  ctaBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.white,
  },
  errorBox: {
    marginHorizontal: SPACING.md,
    marginBottom: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: COLORS.danger,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.danger,
  },
  retryBtn: {
    backgroundColor: COLORS.danger,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADII.sm,
  },
  retryText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.white,
  },
});
