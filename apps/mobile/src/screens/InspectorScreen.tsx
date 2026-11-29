import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { GatewayApi } from "../config/api";
import { COLORS, RADII, SPACING } from "../theme/tokens";
import type { InspectorSnapshot } from "../types/contracts";

interface InspectorScreenProps {
  readonly gatewayUrl: string;
  readonly onChangeGatewayUrl: (url: string) => void;
  readonly refreshSignal: number;
}

export function InspectorScreen({
  gatewayUrl,
  onChangeGatewayUrl,
  refreshSignal,
}: InspectorScreenProps): React.JSX.Element {
  const [urlDraft, setUrlDraft] = useState(gatewayUrl);
  const [snapshot, setSnapshot] = useState<InspectorSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadInspector = useCallback(async (targetUrl: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await GatewayApi.getInspector(targetUrl);
      setSnapshot(data);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Tidak dapat mengakses MCP Inspector.",
      );
      setSnapshot(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setUrlDraft(gatewayUrl);
    void loadInspector(gatewayUrl);
  }, [gatewayUrl, loadInspector, refreshSignal]);

  const handleApplyUrl = (): void => {
    const clean = urlDraft.trim().replace(/\/$/, "");
    if (clean.length > 0) {
      onChangeGatewayUrl(clean);
      void loadInspector(clean);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>MCP Gateway Endpoint</Text>
        <Text style={styles.sectionSubtitle}>
          Ubah URL jika menjalankan backend di Render/Railway atau LAN IP Expo Go.
        </Text>
        <View style={styles.urlRow}>
          <TextInput
            value={urlDraft}
            onChangeText={setUrlDraft}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.urlInput}
            placeholder="http://localhost:3001"
            placeholderTextColor={COLORS.inkSubtle}
          />
          <Pressable
            onPress={handleApplyUrl}
            style={({ pressed }) => [styles.applyBtn, pressed && styles.pressed]}
          >
            <Text style={styles.applyBtnText}>Tes</Text>
          </Pressable>
        </View>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="small" color={COLORS.primary} />
          <Text style={styles.mutedText}>Memeriksa koneksi stdio MCP-A & MCP-B...</Text>
        </View>
      ) : error ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorTitle}>Gateway Offline</Text>
          <Text style={styles.errorBody}>{error}</Text>
          <Pressable
            onPress={() => void loadInspector(gatewayUrl)}
            style={styles.retryBtn}
          >
            <Text style={styles.retryText}>Hubungkan Ulang</Text>
          </Pressable>
        </View>
      ) : snapshot ? (
        <>
          <View style={styles.sectionCard}>
            <View style={styles.headerRow}>
              <Text style={styles.sectionTitle}>Connected MCP Servers (2/2)</Text>
              <Text style={styles.engineBadge}>{snapshot.engine}</Text>
            </View>
            {snapshot.servers.map((srv) => (
              <View key={srv.role} style={styles.serverRow}>
                <View style={styles.serverMeta}>
                  <Text style={styles.serverName}>
                    {srv.role}: {srv.name}
                  </Text>
                  <Text style={styles.serverDetail}>
                    Transport: {srv.transport} · {srv.toolCount} tools · {srv.resourceCount}{" "}
                    resources
                  </Text>
                </View>
                <View
                  style={[
                    styles.statusPill,
                    srv.connected ? styles.pillOk : styles.pillDown,
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      srv.connected ? styles.pillOkText : styles.pillDownText,
                    ]}
                  >
                    {srv.connected ? "ONLINE" : "DOWN"}
                  </Text>
                </View>
              </View>
            ))}
          </View>

          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>
              Discovered MCP Tools ({snapshot.tools.length})
            </Text>
            {snapshot.tools.map((tool) => (
              <View key={`${tool.serverRole}_${tool.name}`} style={styles.toolItem}>
                <View style={styles.toolTop}>
                  <Text
                    style={[
                      styles.roleTag,
                      tool.serverRole === "MCP-A" ? styles.roleRead : styles.roleWrite,
                    ]}
                  >
                    {tool.serverRole}
                  </Text>
                  <Text style={styles.toolName}>{tool.name}</Text>
                </View>
                <Text style={styles.toolDesc}>{tool.description}</Text>
              </View>
            ))}
          </View>

          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>
              Live JSON-RPC Audit Log ({snapshot.traces.length})
            </Text>
            {snapshot.traces.length === 0 ? (
              <Text style={styles.mutedText}>
                Belum ada panggilan MCP. Kirim pesan di tab Concierge untuk merekam trace.
              </Text>
            ) : (
              snapshot.traces.slice(0, 15).map((trace) => (
                <View key={trace.id} style={styles.traceItem}>
                  <Text style={styles.traceTitle}>
                    [{trace.serverRole} {trace.operation}] {trace.toolOrUri} ·{" "}
                    {trace.durationMs}ms
                  </Text>
                  <Text style={styles.traceMono} numberOfLines={2}>
                    {trace.outputPreview}
                  </Text>
                </View>
              ))
            )}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: SPACING.md,
    gap: SPACING.md,
    backgroundColor: COLORS.bg,
  },
  sectionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.sm,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.ink,
  },
  sectionSubtitle: {
    fontSize: 12,
    color: COLORS.inkMuted,
  },
  engineBadge: {
    fontSize: 10,
    fontWeight: "700",
    color: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADII.sm,
  },
  urlRow: {
    flexDirection: "row",
    gap: SPACING.sm,
  },
  urlInput: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
    fontSize: 13,
    color: COLORS.ink,
    fontFamily: "monospace",
  },
  applyBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    justifyContent: "center",
  },
  applyBtnText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.75,
  },
  serverRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: SPACING.sm,
    borderRadius: RADII.md,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.sm,
  },
  serverMeta: {
    flex: 1,
    gap: 2,
  },
  serverName: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.ink,
  },
  serverDetail: {
    fontSize: 11,
    color: COLORS.inkMuted,
    fontVariant: ["tabular-nums"],
  },
  statusPill: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADII.sm,
  },
  pillOk: {
    backgroundColor: COLORS.successSoft,
  },
  pillDown: {
    backgroundColor: COLORS.dangerSoft,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: "700",
  },
  pillOkText: {
    color: COLORS.success,
  },
  pillDownText: {
    color: COLORS.danger,
  },
  toolItem: {
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: 4,
  },
  toolTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  roleTag: {
    fontSize: 10,
    fontWeight: "700",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  roleRead: {
    backgroundColor: COLORS.primarySoft,
    color: COLORS.primary,
  },
  roleWrite: {
    backgroundColor: COLORS.accentWriteSoft,
    color: COLORS.accentWrite,
  },
  toolName: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.ink,
    fontFamily: "monospace",
  },
  toolDesc: {
    fontSize: 12,
    color: COLORS.inkMuted,
    lineHeight: 17,
  },
  traceItem: {
    backgroundColor: COLORS.bg,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
  traceTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.ink,
    fontVariant: ["tabular-nums"],
  },
  traceMono: {
    fontSize: 11,
    color: COLORS.inkSubtle,
    fontFamily: "monospace",
  },
  centerBox: {
    padding: SPACING.lg,
    alignItems: "center",
    gap: SPACING.sm,
  },
  mutedText: {
    fontSize: 13,
    color: COLORS.inkMuted,
  },
  errorCard: {
    backgroundColor: COLORS.dangerSoft,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.danger,
    padding: SPACING.md,
    gap: SPACING.sm,
    alignItems: "flex-start",
  },
  errorTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.danger,
  },
  errorBody: {
    fontSize: 13,
    color: COLORS.ink,
  },
  retryBtn: {
    backgroundColor: COLORS.danger,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADII.sm,
  },
  retryText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: "700",
  },
});
