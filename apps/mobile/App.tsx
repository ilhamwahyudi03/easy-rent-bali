import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Platform,
  Pressable,
  SafeAreaView,
  StatusBar as NativeStatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { ChatTabIcon, HubTabIcon, LedgerTabIcon } from "./src/components/Icons";
import { GatewayApi, resolveDefaultGatewayUrl } from "./src/config/api";
import { ChatScreen } from "./src/screens/ChatScreen";
import { InspectorScreen } from "./src/screens/InspectorScreen";
import { LedgerScreen } from "./src/screens/LedgerScreen";
import { COLORS, RADII, SPACING } from "./src/theme/tokens";
import type { ChatMessage, HealthSnapshot } from "./src/types/contracts";

type ActiveTab = "chat" | "ledger" | "inspector";

export default function App(): React.JSX.Element {
  const [activeTab, setActiveTab] = useState<ActiveTab>("chat");
  const [gatewayUrl, setGatewayUrl] = useState<string>(() => resolveDefaultGatewayUrl());
  const [health, setHealth] = useState<HealthSnapshot | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const sessionId = useMemo(() => `expo_${Date.now().toString(36)}`, []);

  const checkHealth = useCallback(async () => {
    try {
      const res = await GatewayApi.getHealth(gatewayUrl);
      setHealth(res);
    } catch {
      setHealth(null);
    }
  }, [gatewayUrl]);

  const connectedCount = health?.servers.filter((s) => s.connected).length ?? 0;

  useEffect(() => {
    void checkHealth();
  }, [checkHealth, refreshSignal]);

  useEffect(() => {
    const intervalMs = connectedCount === 2 ? 15000 : 3000;
    const timer = setInterval(() => {
      void checkHealth();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [checkHealth, connectedCount]);

  const handleAppendMessages = useCallback((newItems: ChatMessage[]) => {
    setMessages((prev) => [...prev, ...newItems]);
  }, []);

  const handleBookingPersisted = useCallback(() => {
    setRefreshSignal((n) => n + 1);
  }, []);

  const handleGoToChatWithPrompt = useCallback(
    async (prompt: string) => {
      setActiveTab("chat");
      const userMsg: ChatMessage = {
        id: `usr_${Date.now()}`,
        role: "user",
        text: prompt,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMsg]);
      try {
        const result = await GatewayApi.sendChat(gatewayUrl, {
          sessionId,
          message: prompt,
          history: [],
          idempotencyKey: `quick_${sessionId}_${Date.now()}`,
        });
        setMessages((prev) => [
          ...prev,
          {
            id: `ast_${Date.now()}`,
            role: "assistant",
            text: result.reply,
            vehicles: result.vehicles,
            booking: result.booking,
            traces: result.traces,
            engineUsed: result.engineUsed,
            createdAt: new Date().toISOString(),
          },
        ]);
        setRefreshSignal((n) => n + 1);
      } catch (err: unknown) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err_${Date.now()}`,
            role: "assistant",
            text: err instanceof Error ? err.message : "Gagal memproses aksi cepat.",
            error: true,
            createdAt: new Date().toISOString(),
          },
        ]);
      }
    },
    [gatewayUrl, sessionId],
  );

  return (
    <SafeAreaView style={styles.safeRoot}>
      <StatusBar style="dark" />
      <View style={styles.topHeader}>
        <View style={styles.brandCol}>
          <Text style={styles.brandTitle}>Easy Rent Bali</Text>
          <Text style={styles.brandSub}>Expo TypeScript · Two-Way MCP</Text>
        </View>
        <Pressable
          onPress={() => {
            setActiveTab("inspector");
            void checkHealth();
          }}
          style={[
            styles.mcpStatusPill,
            connectedCount === 2 ? styles.mcpPillOk : styles.mcpPillWarn,
          ]}
        >
          <View
            style={[
              styles.statusDot,
              { backgroundColor: connectedCount === 2 ? COLORS.success : COLORS.danger },
            ]}
          />
          <Text
            style={[
              styles.mcpStatusText,
              { color: connectedCount === 2 ? COLORS.success : COLORS.danger },
            ]}
          >
            {connectedCount === 2 ? "2/2 MCP Live" : "MCP Offline"}
          </Text>
        </Pressable>
      </View>

      <View style={styles.contentArea}>
        {activeTab === "chat" && (
          <ChatScreen
            gatewayUrl={gatewayUrl}
            sessionId={sessionId}
            messages={messages}
            onAppendMessages={handleAppendMessages}
            onBookingPersisted={handleBookingPersisted}
          />
        )}
        {activeTab === "ledger" && (
          <LedgerScreen
            gatewayUrl={gatewayUrl}
            refreshSignal={refreshSignal}
            onGoToChatWithPrompt={(p) => void handleGoToChatWithPrompt(p)}
          />
        )}
        {activeTab === "inspector" && (
          <InspectorScreen
            gatewayUrl={gatewayUrl}
            onChangeGatewayUrl={(url) => setGatewayUrl(url)}
            refreshSignal={refreshSignal}
          />
        )}
      </View>

      <View style={styles.tabBar}>
        <Pressable
          onPress={() => setActiveTab("chat")}
          style={styles.tabItem}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === "chat" }}
        >
          <ChatTabIcon color={activeTab === "chat" ? COLORS.primary : COLORS.inkSubtle} />
          <Text
            style={[
              styles.tabLabel,
              activeTab === "chat" && styles.tabLabelActive,
            ]}
          >
            Concierge
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setActiveTab("ledger")}
          style={styles.tabItem}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === "ledger" }}
        >
          <LedgerTabIcon
            color={activeTab === "ledger" ? COLORS.primary : COLORS.inkSubtle}
          />
          <Text
            style={[
              styles.tabLabel,
              activeTab === "ledger" && styles.tabLabelActive,
            ]}
          >
            Ledger & Fleet
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setActiveTab("inspector")}
          style={styles.tabItem}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === "inspector" }}
        >
          <HubTabIcon
            color={activeTab === "inspector" ? COLORS.primary : COLORS.inkSubtle}
          />
          <Text
            style={[
              styles.tabLabel,
              activeTab === "inspector" && styles.tabLabelActive,
            ]}
          >
            MCP Hub
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeRoot: {
    flex: 1,
    minHeight: 0,
    backgroundColor: COLORS.surface,
    paddingTop: Platform.OS === "android" ? (NativeStatusBar.currentHeight ?? 24) : 0,
  },
  topHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  brandCol: {
    gap: 1,
  },
  brandTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: COLORS.ink,
  },
  brandSub: {
    fontSize: 11,
    color: COLORS.inkMuted,
  },
  mcpStatusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  mcpPillOk: {
    backgroundColor: COLORS.successSoft,
  },
  mcpPillWarn: {
    backgroundColor: COLORS.dangerSoft,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  mcpStatusText: {
    fontSize: 11,
    fontWeight: "700",
  },
  contentArea: {
    flex: 1,
    minHeight: 0,
    backgroundColor: COLORS.bg,
  },
  tabBar: {
    flexShrink: 0,
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.surface,
    paddingVertical: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: COLORS.inkSubtle,
  },
  tabLabelActive: {
    color: COLORS.primary,
    fontWeight: "700",
  },
});
