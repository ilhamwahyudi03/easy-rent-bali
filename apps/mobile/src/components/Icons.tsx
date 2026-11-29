import React from "react";
import { StyleSheet, View } from "react-native";

interface IconProps {
  readonly color: string;
}

export function ChatTabIcon({ color }: IconProps): React.JSX.Element {
  return (
    <View style={styles.box}>
      <View style={[styles.bubbleOutline, { borderColor: color }]}>
        <View style={[styles.dotRow]}>
          <View style={[styles.dot, { backgroundColor: color }]} />
          <View style={[styles.dot, { backgroundColor: color }]} />
          <View style={[styles.dot, { backgroundColor: color }]} />
        </View>
      </View>
    </View>
  );
}

export function LedgerTabIcon({ color }: IconProps): React.JSX.Element {
  return (
    <View style={styles.box}>
      <View style={[styles.ledgerOutline, { borderColor: color }]}>
        <View style={[styles.lineLong, { backgroundColor: color }]} />
        <View style={[styles.lineShort, { backgroundColor: color }]} />
        <View style={[styles.lineLong, { backgroundColor: color }]} />
      </View>
    </View>
  );
}

export function HubTabIcon({ color }: IconProps): React.JSX.Element {
  return (
    <View style={styles.box}>
      <View style={styles.hubRow}>
        <View style={[styles.node, { borderColor: color }]} />
        <View style={[styles.connector, { backgroundColor: color }]} />
        <View style={[styles.nodeFilled, { backgroundColor: color }]} />
      </View>
    </View>
  );
}

export function SendArrowIcon({ color }: IconProps): React.JSX.Element {
  return (
    <View style={styles.arrowWrap}>
      <View style={[styles.arrowShaft, { backgroundColor: color }]} />
      <View style={[styles.arrowHead, { borderTopColor: color, borderRightColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  bubbleOutline: {
    width: 20,
    height: 15,
    borderWidth: 1.8,
    borderRadius: 6,
    borderBottomLeftRadius: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  dotRow: {
    flexDirection: "row",
    gap: 2.5,
  },
  dot: {
    width: 2.5,
    height: 2.5,
    borderRadius: 2,
  },
  ledgerOutline: {
    width: 17,
    height: 19,
    borderWidth: 1.8,
    borderRadius: 4,
    paddingHorizontal: 3,
    justifyContent: "center",
    gap: 3,
  },
  lineLong: {
    height: 1.8,
    width: "100%",
    borderRadius: 1,
  },
  lineShort: {
    height: 1.8,
    width: "65%",
    borderRadius: 1,
  },
  hubRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  node: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.8,
  },
  connector: {
    width: 6,
    height: 1.8,
  },
  nodeFilled: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  arrowWrap: {
    width: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  arrowShaft: {
    width: 11,
    height: 2,
    borderRadius: 1,
  },
  arrowHead: {
    position: "absolute",
    right: 2,
    width: 7,
    height: 7,
    borderTopWidth: 2,
    borderRightWidth: 2,
    transform: [{ rotate: "45deg" }],
  },
});
