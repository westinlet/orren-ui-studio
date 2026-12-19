import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useOrren } from "../../context/orren-provider";
import type { OrrenToolApprovalRecord } from "../../types";

export interface OrrenToolApprovalCardProps {
  approval: OrrenToolApprovalRecord;
}

export function OrrenToolApprovalCard({ approval }: OrrenToolApprovalCardProps) {
  const { theme, resolveToolApproval } = useOrren();
  const [busy, setBusy] = useState(false);

  const act = async (
    decision: "approve" | "deny",
    scope: "once" | "session" = "once"
  ) => {
    setBusy(true);
    try {
      await resolveToolApproval(approval._id, decision, scope);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View
      style={{
        borderRadius: theme.radius,
        borderWidth: 1,
        borderColor: theme.colors.primary,
        backgroundColor: theme.colors.surface,
        padding: 12,
        gap: 10,
      }}
    >
      <View style={{ gap: 2 }}>
        <Text style={{ fontSize: 13.5, fontWeight: "700", color: theme.colors.text }}>
          Approval required: {approval.toolName}
        </Text>
        {approval.mcpServerName && (
          <Text style={{ fontSize: 12, color: theme.colors.mutedText }}>
            {approval.mcpServerName}
          </Text>
        )}
      </View>

      {approval.args && (
        <View
          style={{
            borderRadius: theme.radiusSm,
            backgroundColor: theme.colors.toolSurfaceBg,
            padding: 8,
          }}
        >
          <Text
            style={{
              fontSize: 11.5,
              color: theme.colors.text,
              fontFamily: theme.monoFontFamily,
            }}
          >
            {JSON.stringify(approval.args, null, 2)}
          </Text>
        </View>
      )}

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Pressable
          disabled={busy}
          onPress={() => void act("approve", "once")}
          style={{
            backgroundColor: theme.colors.primary,
            borderRadius: theme.radiusSm,
            paddingHorizontal: 12,
            paddingVertical: 8,
          }}
        >
          <Text
            style={{
              fontSize: 12.5,
              fontWeight: "600",
              color: theme.colors.primaryForeground,
            }}
          >
            Approve
          </Text>
        </Pressable>
        <Pressable
          disabled={busy}
          onPress={() => void act("approve", "session")}
          style={{
            borderWidth: 1,
            borderColor: theme.colors.border,
            borderRadius: theme.radiusSm,
            paddingHorizontal: 12,
            paddingVertical: 8,
          }}
        >
          <Text style={{ fontSize: 12.5, fontWeight: "600", color: theme.colors.text }}>
            Allow for session
          </Text>
        </Pressable>
        <Pressable
          disabled={busy}
          onPress={() => void act("deny", "once")}
          style={{
            borderWidth: 1,
            borderColor: "#ef4444",
            borderRadius: theme.radiusSm,
            paddingHorizontal: 12,
            paddingVertical: 8,
          }}
        >
          <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#ef4444" }}>
            Deny
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
