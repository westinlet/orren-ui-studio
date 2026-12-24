import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

export interface OrrenDatabaseCardProps {
  databaseId: string;
  databaseName: string;
  tableId?: string;
  tableName?: string;
  subtitle?: string;
  onPress?: (databaseId: string, tableId?: string) => void;
}

export function OrrenDatabaseCard({
  databaseId,
  databaseName,
  tableId,
  tableName,
  subtitle,
  onPress,
}: OrrenDatabaseCardProps) {
  return (
    <Pressable
      onPress={() => onPress?.(databaseId, tableId)}
      style={styles.card}
    >
      <View style={styles.cardContent}>
        <Text style={styles.title} numberOfLines={1}>
          {databaseName}
          {tableName ? ` / ${tableName}` : ""}
        </Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {subtitle ?? "Structured database"}
        </Text>
      </View>
      <Text style={styles.action}>Open</Text>
    </Pressable>
  );
}

export interface OrrenDatabaseTableViewerProps {
  tableName: string;
  columns: Array<{ name: string; displayName?: string }>;
  rows: Record<string, unknown>[];
}

export function OrrenDatabaseTableViewer({
  tableName,
  columns,
  rows,
}: OrrenDatabaseTableViewerProps) {
  return (
    <View style={styles.viewer}>
      <Text style={styles.viewerHeader}>{tableName}</Text>
      <ScrollView horizontal>
        <View>
          <View style={styles.headerRow}>
            {columns.map((c) => (
              <Text key={c.name} style={styles.headerCell} numberOfLines={1}>
                {c.displayName ?? c.name}
              </Text>
            ))}
          </View>
          {rows.map((row, idx) => (
            <View key={String(row._id ?? idx)} style={styles.dataRow}>
              {columns.map((c) => {
                const v = row[c.name];
                const str =
                  v === null || v === undefined
                    ? "—"
                    : typeof v === "object"
                      ? JSON.stringify(v)
                      : String(v);
                return (
                  <Text key={c.name} style={styles.dataCell} numberOfLines={1}>
                    {str}
                  </Text>
                );
              })}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

export interface OrrenDatabaseCollectionProps {
  databases: Array<{
    _id: string;
    name: string;
    scope: "personal" | "organization";
    tableCount: number;
  }>;
  onSelect?: (databaseId: string) => void;
}

export function OrrenDatabaseCollection({
  databases,
  onSelect,
}: OrrenDatabaseCollectionProps) {
  return (
    <ScrollView contentContainerStyle={styles.collection}>
      {databases.map((db) => (
        <OrrenDatabaseCard
          key={db._id}
          databaseId={db._id}
          databaseName={db.name}
          subtitle={`${db.scope === "organization" ? "Organization" : "Personal"} · ${db.tableCount} tables`}
          onPress={(id) => onSelect?.(id)}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d6d3cd",
    backgroundColor: "#faf8f5",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  cardContent: { flex: 1, marginRight: 8 },
  title: { fontSize: 13, fontWeight: "600", color: "#1c2b22" },
  subtitle: { fontSize: 11, color: "#647069", marginTop: 2 },
  action: { fontSize: 12, fontWeight: "600", color: "#1b5e3c" },
  viewer: { flex: 1 },
  viewerHeader: {
    fontSize: 14,
    fontWeight: "600",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  headerRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#d6d3cd",
    backgroundColor: "#f3f0ea",
  },
  headerCell: {
    width: 120,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 11,
    fontWeight: "600",
  },
  dataRow: {
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e5e2dc",
  },
  dataCell: {
    width: 120,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 12,
  },
  collection: { gap: 8, padding: 12 },
});
