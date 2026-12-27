import React, { useCallback, useEffect, useRef } from "react";
import { FlatList, Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useOrren } from "../../context/orren-provider";
import { OrrenSessionHeader } from "./orren-session-header";

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

function isClientInvalidated(
  client: { isAuthInvalidated?: () => boolean } | null | undefined
): boolean {
  return Boolean(
    client &&
      typeof client.isAuthInvalidated === "function" &&
      client.isAuthInvalidated()
  );
}

export interface OrrenPersistentHeaderProps {
  style?: StyleProp<ViewStyle>;
  displayNumber?: number;
  screenOpen?: boolean;
  onToggleScreen?: () => void;
  onOpenDrawer?: () => void;
  showDrawerButton?: boolean;
}

export function OrrenPersistentHeader({
  style,
  displayNumber,
  screenOpen,
  onToggleScreen,
  onOpenDrawer,
  showDrawerButton,
}: OrrenPersistentHeaderProps) {
  const { theme } = useOrren();

  return (
    <OrrenSessionHeader
      style={style}
      onOpenDrawer={onOpenDrawer}
      showDrawerButton={showDrawerButton}
      rightSlot={
        onToggleScreen ? (
          <Pressable
            onPress={onToggleScreen}
            style={{
              borderRadius: theme.radiusSm,
              borderWidth: 1,
              borderColor: screenOpen ? theme.colors.primary : theme.colors.border,
              backgroundColor: screenOpen
                ? theme.colors.primary
                : theme.colors.background,
              paddingHorizontal: 10,
              paddingVertical: 5,
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: "600",
                color: screenOpen
                  ? theme.colors.primaryForeground
                  : theme.colors.text,
              }}
            >
              {displayNumber ? `Display :${displayNumber}` : "Screen"}
            </Text>
          </Pressable>
        ) : null
      }
    />
  );
}

export interface OrrenPersistentAgentListProps {
  style?: StyleProp<ViewStyle>;
  onSelectAgent?: (agentId: string, sessionId?: string) => void;
}

export function OrrenPersistentAgentList({
  style,
  onSelectAgent,
}: OrrenPersistentAgentListProps) {
  const {
    authIdentityKey,
    client,
    designPreview,
    persistentAgents,
    refreshPersistentAgents,
    selectedAgentId,
    selectSession,
    theme,
  } = useOrren();

  const mountedRef = useRef(true);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const requestSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    requestSeqRef.current += 1;
  }, [authIdentityKey]);

  useEffect(() => {
    void refreshPersistentAgents();
  }, [refreshPersistentAgents]);

  const handleSelectPersistentAgent = useCallback(
    async (agentId: string, existingSessionId?: string) => {
      if (designPreview) return;
      const capturedClient = client;
      const expectedIdentity = authIdentityKeyRef.current;
      const seq = ++requestSeqRef.current;
      const isStale = () =>
        !mountedRef.current ||
        requestSeqRef.current !== seq ||
        authIdentityKeyRef.current !== expectedIdentity ||
        isClientInvalidated(capturedClient);

      if (isStale()) return;

      let targetSessionId = existingSessionId;
      if (!targetSessionId) {
        try {
          const opened = await capturedClient.openPersistentAgent(agentId);
          if (isStale()) return;
          targetSessionId = opened.session._id;
          void refreshPersistentAgents();
        } catch (err) {
          if (isAbortError(err) || isStale()) {
            return;
          }
          return;
        }
      }

      if (!targetSessionId || isStale()) return;
      await selectSession(targetSessionId);
      if (isStale()) return;
      onSelectAgent?.(agentId, targetSessionId);
    },
    [client, designPreview, onSelectAgent, refreshPersistentAgents, selectSession]
  );

  return (
    <View
      style={[
        {
          flex: 1,
          backgroundColor: theme.colors.surface,
          padding: 12,
          gap: 8,
        },
        style,
      ]}
    >
      <Text style={{ fontSize: 14, fontWeight: "700", color: theme.colors.text }}>
        Persistent Agents
      </Text>
      <FlatList
        data={persistentAgents}
        keyExtractor={(item) => item.agentId}
        contentContainerStyle={{ gap: 8 }}
        ListEmptyComponent={
          <Text style={{ fontSize: 13, color: theme.colors.mutedText }}>
            No persistent agents available.
          </Text>
        }
        renderItem={({ item }) => {
          const active = item.agentId === selectedAgentId;
          return (
            <Pressable
              onPress={() => {
                void handleSelectPersistentAgent(item.agentId, item.sessionId);
              }}
              style={{
                padding: 12,
                borderRadius: theme.radiusSm,
                borderWidth: 1,
                borderColor: active ? theme.colors.primary : theme.colors.border,
                backgroundColor: theme.colors.background,
                gap: 4,
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: "600", color: theme.colors.text }}>
                {item.agentName}
              </Text>
              <Text style={{ fontSize: 12, color: theme.colors.mutedText }}>
                {item.displayNumber ? `Display :${item.displayNumber}` : "Ready"}
                {item.computerStatus ? ` · ${item.computerStatus}` : ""}
              </Text>
            </Pressable>
          );
        }}
      />
    </View>
  );
}
