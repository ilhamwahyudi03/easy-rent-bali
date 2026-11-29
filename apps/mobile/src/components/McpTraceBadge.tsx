import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS, RADII, SPACING } from "../theme/tokens";
import type { McpTraceEvent } from "../types/contracts";

interface McpTraceBadgeProps {
  readonly traces: readonly McpTraceEvent[];
}

export function McpTraceBadge({ traces }: McpTraceBadgeProps): React.JSX.Element | null {
  const [expanded, setExpanded] = useState(false);

  if (traces.length === 0) {
    return null;
  }

  const readCount = traces.filter((t) => t.operation === "READ").length;
  const writeCount = traces.filter((t) => t.operation === "WRITE").length;
  const totalMs = traces.reduce((acc, t) => acc + t.durationMs, 0);

  return (
    <View style={styles.container}>
      <Pressable
        onPress={() => setExpanded((prev) => !prev)}
        style={({ pressed }) => [styles.summaryRow, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel="Toggle MCP execution trace"
      >
        <View style={styles.pillsRow}>
          {readCount > 0 && (
            <View style={[styles.pill, styles.pillRead]}>
              <Text style={[styles.pillText, styles.pillReadText]}>
                MCP-A READ ×{readCount}
              </Text>
            </View>
          )}
          {writeCount > 0 && (
            <View style={[styles.pill, styles.pillWrite]}>
              <Text style={[styles.pillText, styles.pillWriteText]}>
                MCP-B WRITE ×{writeCount}
              </Text>
            </View>
          )}
          <Text style={styles.latencyText}>{totalMs} ms</Text>
        </View>
        <Text style={styles.chevron}>{expanded ? "Hide JSON-RPC ▲" : "Trace ▼"}</Text>
      </Pressable>

      {expanded && (
        <View style={styles.detailsList}>
          {traces.map((trace) => {
            const isWrite = trace.operation === "WRITE";
            return (
              <View key={trace.id} style={styles.traceItem}>
                <View style={styles.traceHeader}>
                  <View
                    style={[
                      styles.opTag,
                      isWrite ? styles.opWrite : styles.opRead,
                    ]}
                  >
                    <Text
                      style={[
                        styles.opTagText,
                        isWrite ? styles.opWriteText : styles.opReadText,
                      ]}
                    >
                      {trace.serverRole} · {trace.operation}
                    </Text>
                  </View>
                  <Text style={styles.toolName}>{trace.toolOrUri}</Text>
                  <Text
                    style={[
                      styles.statusText,
                      trace.success ? styles.statusOk : styles.statusErr,
                    ]}
                  >
                    {trace.success ? `${trace.durationMs}ms` : "ERR"}
                  </Text>
                </View>

                <Text style={styles.monoLabel} numberOfLines={2}>
                  in: {JSON.stringify(trace.input)}
                </Text>
                <Text style={styles.monoPreview} numberOfLines={3}>
                  out: {trace.outputPreview}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.sm,
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  pressed: {
    opacity: 0.72,
  },
  pillsRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: SPACING.xs,
    flex: 1,
  },
  pill: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADII.sm,
  },
  pillRead: {
    backgroundColor: COLORS.primarySoft,
  },
  pillWrite: {
    backgroundColor: COLORS.accentWriteSoft,
  },
  pillText: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  pillReadText: {
    color: COLORS.primary,
  },
  pillWriteText: {
    color: COLORS.accentWrite,
  },
  latencyText: {
    fontSize: 11,
    color: COLORS.inkSubtle,
    fontVariant: ["tabular-nums"],
  },
  chevron: {
    fontSize: 11,
    fontWeight: "600",
    color: COLORS.primary,
  },
  detailsList: {
    marginTop: SPACING.sm,
    gap: SPACING.sm,
  },
  traceItem: {
    backgroundColor: COLORS.bg,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
  traceHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
  },
  opTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  opRead: {
    backgroundColor: COLORS.primarySoft,
  },
  opWrite: {
    backgroundColor: COLORS.accentWriteSoft,
  },
  opTagText: {
    fontSize: 10,
    fontWeight: "700",
  },
  opReadText: {
    color: COLORS.primary,
  },
  opWriteText: {
    color: COLORS.accentWrite,
  },
  toolName: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.ink,
    flex: 1,
  },
  statusText: {
    fontSize: 11,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  statusOk: {
    color: COLORS.success,
  },
  statusErr: {
    color: COLORS.danger,
  },
  monoLabel: {
    fontSize: 11,
    color: COLORS.inkMuted,
    fontFamily: "monospace",
  },
  monoPreview: {
    fontSize: 11,
    color: COLORS.inkSubtle,
    fontFamily: "monospace",
  },
});
