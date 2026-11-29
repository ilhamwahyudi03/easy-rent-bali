import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { GatewayApi } from "../config/api";
import { COLORS, RADII, SPACING } from "../theme/tokens";
import type { ChatMessage, Vehicle } from "../types/contracts";
import { BookingCard } from "../components/BookingCard";
import { SendArrowIcon } from "../components/Icons";
import { McpTraceBadge } from "../components/McpTraceBadge";
import { VehicleCard } from "../components/VehicleCard";

interface ChatScreenProps {
  readonly gatewayUrl: string;
  readonly sessionId: string;
  readonly messages: readonly ChatMessage[];
  readonly onAppendMessages: (newItems: ChatMessage[]) => void;
  readonly onBookingPersisted: () => void;
}

const QUICK_PROMPTS = [
  {
    label: "MPV Kuta < 500rb & Booking",
    prompt: "Carikan MPV di Kuta di bawah 500rb untuk 3 hari lalu booking atas nama Budi Santoso",
  },
  {
    label: "Cari SUV Canggu",
    prompt: "Cari SUV tersedia di Canggu",
  },
  {
    label: "Tambah Surf Rack",
    prompt: "Tambahkan Surf Rack ke booking terakhir",
  },
  {
    label: "Lihat Booking MCP-B",
    prompt: "Lihat semua booking tersimpan",
  },
  {
    label: "Syarat Sewa Bali",
    prompt: "Apa syarat sewa dan deposit di Easy Rent Bali?",
  },
] as const;

export function ChatScreen({
  gatewayUrl,
  sessionId,
  messages,
  onAppendMessages,
  onBookingPersisted,
}: ChatScreenProps): React.JSX.Element {
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(false);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const listRef = useRef<FlatList<ChatMessage> | null>(null);

  const handleSend = async (overrideText?: string): Promise<void> => {
    const trimmed = (overrideText ?? inputText).trim();
    if (!trimmed || loading) {
      return;
    }

    if (!overrideText) {
      setInputText("");
    }
    setErrorBanner(null);
    setLastFailedPrompt(null);

    const userMsg: ChatMessage = {
      id: `usr_${Date.now()}`,
      role: "user",
      text: trimmed,
      createdAt: new Date().toISOString(),
    };
    onAppendMessages([userMsg]);
    setLoading(true);

    try {
      const history = messages
        .filter((m) => !m.error)
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.text }));

      const result = await GatewayApi.sendChat(gatewayUrl, {
        sessionId,
        message: trimmed,
        history,
        idempotencyKey: `chat_${sessionId}_${Date.now()}`,
      });

      const assistantMsg: ChatMessage = {
        id: `ast_${Date.now()}`,
        role: "assistant",
        text: result.reply,
        vehicles: result.vehicles,
        booking: result.booking,
        traces: result.traces,
        engineUsed: result.engineUsed,
        createdAt: new Date().toISOString(),
      };
      onAppendMessages([assistantMsg]);

      const hadWrite = result.traces.some((t) => t.operation === "WRITE" && t.success);
      if (hadWrite || result.booking) {
        onBookingPersisted();
      }
    } catch (err: unknown) {
      const errText =
        err instanceof Error
          ? err.message
          : "Gagal terhubung ke MCP Gateway. Pastikan server port 3001 aktif.";
      setErrorBanner(errText);
      setLastFailedPrompt(trimmed);
      onAppendMessages([
        {
          id: `err_${Date.now()}`,
          role: "assistant",
          text: `Koneksi MCP gagal: ${errText}`,
          error: true,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
      setTimeout(() => {
        listRef.current?.scrollToEnd({ animated: true });
      }, 60);
    }
  };

  const handleQuickBookVehicle = (vehicle: Vehicle): void => {
    void handleSend(
      `Booking ${vehicle.model} di ${vehicle.hub.replace("_HUB", "")} 2 hari atas nama Tamu Expo`,
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={90}
    >
      {messages.length === 0 ? (
        <ScrollView contentContainerStyle={styles.emptyContainer}>
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Easy Rent Bali AI Concierge</Text>
            <Text style={styles.emptyBody}>
              Asisten reservasi kendaraan Bali dengan arsitektur dua arah Model Context Protocol:
            </Text>
            <View style={styles.flowExplain}>
              <View style={styles.flowRow}>
                <View style={[styles.flowTag, styles.tagRead]}>
                  <Text style={styles.tagReadText}>MCP-A READ</Text>
                </View>
                <Text style={styles.flowText}>
                  Query katalog armada, tarif harian, ketersediaan & kebijakan sewa.
                </Text>
              </View>
              <View style={styles.flowRow}>
                <View style={[styles.flowTag, styles.tagWrite]}>
                  <Text style={styles.tagWriteText}>MCP-B WRITE</Text>
                </View>
                <Text style={styles.flowText}>
                  Buat, ubah add-on, batalkan & simpan reservasi secara persisten.
                </Text>
              </View>
            </View>
          </View>

          <Text style={styles.suggestHeading}>Coba Alur Dua Arah</Text>
          <View style={styles.chipsWrap}>
            {QUICK_PROMPTS.map((item) => (
              <Pressable
                key={item.label}
                onPress={() => void handleSend(item.prompt)}
                style={({ pressed }) => [styles.chipBtn, pressed && styles.chipPressed]}
              >
                <Text style={styles.chipLabel}>{item.label}</Text>
                <Text style={styles.chipSub} numberOfLines={1}>
                  {item.prompt}
                </Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      ) : (
        <FlatList
          ref={listRef}
          style={styles.feedList}
          data={messages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.feedContent}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          renderItem={({ item }) => {
            const isUser = item.role === "user";
            return (
              <View
                style={[
                  styles.bubbleWrap,
                  isUser ? styles.bubbleWrapUser : styles.bubbleWrapAssistant,
                ]}
              >
                <View
                  style={[
                    styles.bubble,
                    isUser
                      ? styles.bubbleUser
                      : item.error
                        ? styles.bubbleError
                        : styles.bubbleAssistant,
                  ]}
                >
                  {!isUser && item.engineUsed && (
                    <Text style={styles.engineLabel}>{item.engineUsed}</Text>
                  )}
                  <Text
                    style={[
                      styles.bubbleText,
                      isUser
                        ? styles.bubbleTextUser
                        : item.error
                          ? styles.bubbleTextError
                          : styles.bubbleTextAssistant,
                    ]}
                  >
                    {item.text}
                  </Text>

                  {!isUser && item.vehicles && item.vehicles.length > 0 && (
                    <View style={styles.cardsStack}>
                      {item.vehicles.map((v) => (
                        <VehicleCard
                          key={v.id}
                          vehicle={v}
                          compact
                          onQuickBook={handleQuickBookVehicle}
                        />
                      ))}
                    </View>
                  )}

                  {!isUser && item.booking && (
                    <View style={styles.cardsStack}>
                      <BookingCard booking={item.booking} />
                    </View>
                  )}

                  {!isUser && item.traces && item.traces.length > 0 && (
                    <McpTraceBadge traces={item.traces} />
                  )}
                </View>
              </View>
            );
          }}
          ListFooterComponent={
            loading ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={COLORS.primary} />
                <Text style={styles.loadingText}>
                  Menjalankan kueri MCP-A & persistensi MCP-B...
                </Text>
              </View>
            ) : undefined
          }
        />
      )}

      {errorBanner && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText} numberOfLines={2}>
            {errorBanner}
          </Text>
          {lastFailedPrompt && (
            <Pressable
              onPress={() => void handleSend(lastFailedPrompt)}
              style={({ pressed }) => [styles.retryBtn, pressed && styles.chipPressed]}
            >
              <Text style={styles.retryBtnText}>Coba Lagi</Text>
            </Pressable>
          )}
        </View>
      )}

      {messages.length > 0 && (
        <View style={styles.quickStripWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickStrip}
            style={styles.quickStripScroll}
          >
            {QUICK_PROMPTS.map((item) => (
              <Pressable
                key={item.label}
                disabled={loading}
                onPress={() => void handleSend(item.prompt)}
                style={({ pressed }) => [styles.miniChip, pressed && styles.chipPressed]}
              >
                <Text style={styles.miniChipText}>{item.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}

      <View style={styles.composerBar}>
        <TextInput
          value={inputText}
          onChangeText={setInputText}
          placeholder="Cari unit Bali atau buat booking..."
          placeholderTextColor={COLORS.inkSubtle}
          style={styles.input}
          multiline
          maxLength={600}
          onSubmitEditing={() => void handleSend()}
          returnKeyType="send"
        />
        <Pressable
          disabled={loading || inputText.trim().length === 0}
          onPress={() => void handleSend()}
          style={({ pressed }) => [
            styles.sendButton,
            (loading || inputText.trim().length === 0) && styles.sendDisabled,
            pressed && styles.sendPressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Kirim pesan"
        >
          {loading ? (
            <ActivityIndicator size="small" color={COLORS.white} />
          ) : (
            <SendArrowIcon color={COLORS.white} />
          )}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
    backgroundColor: COLORS.bg,
  },
  feedList: {
    flex: 1,
    minHeight: 0,
  },
  emptyContainer: {
    padding: SPACING.md,
    gap: SPACING.md,
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: COLORS.ink,
  },
  emptyBody: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.inkMuted,
  },
  flowExplain: {
    marginTop: SPACING.sm,
    gap: SPACING.sm,
  },
  flowRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  flowTag: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADII.sm,
  },
  tagRead: {
    backgroundColor: COLORS.primarySoft,
  },
  tagWrite: {
    backgroundColor: COLORS.accentWriteSoft,
  },
  tagReadText: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.primary,
  },
  tagWriteText: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.accentWrite,
  },
  flowText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.ink,
    lineHeight: 18,
  },
  suggestHeading: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.inkMuted,
    marginTop: SPACING.sm,
  },
  chipsWrap: {
    gap: SPACING.sm,
  },
  chipBtn: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 2,
  },
  chipPressed: {
    opacity: 0.72,
  },
  chipLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.primary,
  },
  chipSub: {
    fontSize: 12,
    color: COLORS.inkMuted,
  },
  feedContent: {
    padding: SPACING.md,
    gap: SPACING.md,
  },
  bubbleWrap: {
    flexDirection: "row",
  },
  bubbleWrapUser: {
    justifyContent: "flex-end",
  },
  bubbleWrapAssistant: {
    justifyContent: "flex-start",
  },
  bubble: {
    maxWidth: "92%",
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  bubbleUser: {
    backgroundColor: COLORS.primary,
    borderBottomRightRadius: RADII.sm,
  },
  bubbleAssistant: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderBottomLeftRadius: RADII.sm,
    width: "100%",
  },
  bubbleError: {
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: COLORS.danger,
  },
  engineLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: COLORS.inkSubtle,
    textTransform: "uppercase",
    marginBottom: 4,
    letterSpacing: 0.4,
  },
  bubbleText: {
    fontSize: 14,
    lineHeight: 21,
  },
  bubbleTextUser: {
    color: COLORS.white,
  },
  bubbleTextAssistant: {
    color: COLORS.ink,
  },
  bubbleTextError: {
    color: COLORS.danger,
  },
  cardsStack: {
    marginTop: SPACING.sm,
    gap: SPACING.sm,
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
  },
  loadingText: {
    fontSize: 13,
    color: COLORS.inkMuted,
  },
  errorBanner: {
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.dangerSoft,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.danger,
    gap: SPACING.sm,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.danger,
  },
  retryBtn: {
    backgroundColor: COLORS.danger,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADII.sm,
  },
  retryBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.white,
  },
  quickStripWrap: {
    flexShrink: 0,
    flexGrow: 0,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.bg,
    paddingVertical: SPACING.sm,
  },
  quickStripScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  quickStrip: {
    paddingHorizontal: SPACING.md,
    gap: SPACING.sm,
    alignItems: "center",
  },
  miniChip: {
    minHeight: 34,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  miniChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.primary,
  },
  composerBar: {
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "flex-end",
    padding: SPACING.sm,
    paddingHorizontal: SPACING.md,
    gap: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 110,
    backgroundColor: COLORS.bg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.ink,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  sendDisabled: {
    backgroundColor: COLORS.surfaceAlt,
  },
  sendPressed: {
    backgroundColor: COLORS.primaryPressed,
    transform: [{ scale: 0.96 }],
  },
});
