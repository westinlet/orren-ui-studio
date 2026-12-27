import React from "react";
import { Pressable, Text, View } from "react-native";
import { useOrren } from "../../context/orren-provider";
import {
  isSafeExternalUrl,
  isSafeMcpConnectUrl,
  type OrrenMcpConnectPayload,
} from "../../types";

async function safeOpenUrl(
  openUrl: ((url: string) => Promise<void> | void) | undefined,
  url: string
): Promise<void> {
  if (!openUrl) return;
  try {
    await Promise.resolve(openUrl(url));
  } catch {
    // Ignore URL open failures to prevent unhandled promise rejections
  }
}

export interface OrrenMcpConnectCardProps {
  payload: OrrenMcpConnectPayload;
}

export function OrrenMcpConnectCard({ payload }: OrrenMcpConnectCardProps) {
  const { client, trustedOAuthOrigins, theme, adapters } = useOrren();
  const allowedOrigins = trustedOAuthOrigins ?? client.getTrustedOrigins();

  return (
    <View
      style={{
        borderRadius: theme.radius,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface,
        padding: 12,
        gap: 8,
      }}
    >
      <Text
        style={{
          fontSize: 14,
          fontWeight: "700",
          color: theme.colors.text,
          fontFamily: theme.fontFamily,
        }}
      >
        Connect {payload.serverName}
      </Text>
      {(payload.reason || payload.description) && (
        <Text
          style={{
            fontSize: 13,
            lineHeight: 18,
            color: theme.colors.mutedText,
            fontFamily: theme.fontFamily,
          }}
        >
          {payload.reason || payload.description}
        </Text>
      )}
      <Pressable
        onPress={() => {
          if (
            !isSafeExternalUrl(payload.connectUrl) ||
            !isSafeMcpConnectUrl(payload.connectUrl, { allowedOrigins })
          ) {
            return;
          }
          void safeOpenUrl(adapters?.openUrl, payload.connectUrl);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Connect ${payload.serverName}`}
        style={{
          alignSelf: "flex-start",
          backgroundColor: theme.colors.primary,
          borderRadius: theme.radiusSm,
          paddingHorizontal: 14,
          paddingVertical: 8,
        }}
      >
        <Text
          style={{
            fontSize: 13,
            fontWeight: "600",
            color: theme.colors.primaryForeground,
          }}
        >
          Authorize & Connect
        </Text>
      </Pressable>
    </View>
  );
}
