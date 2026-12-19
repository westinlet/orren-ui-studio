import React, { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useOrren } from "../../context/orren-provider";
import type {
  OrrenUserQuestionAnswerItem,
  OrrenUserQuestionRecord,
} from "../../types";

export interface OrrenUserQuestionCardProps {
  record: OrrenUserQuestionRecord;
}

export function OrrenUserQuestionCard({ record }: OrrenUserQuestionCardProps) {
  const { theme, answerUserQuestion } = useOrren();
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [freeText, setFreeText] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const toggleOption = (qId: string, option: string, multi?: boolean) => {
    setSelected((prev) => {
      const current = prev[qId] ?? [];
      if (multi) {
        return {
          ...prev,
          [qId]: current.includes(option)
            ? current.filter((o) => o !== option)
            : [...current, option],
        };
      }
      return { ...prev, [qId]: [option] };
    });
  };

  const handleSubmit = async () => {
    setBusy(true);
    try {
      const answers: OrrenUserQuestionAnswerItem[] = record.questions.map((q) => ({
        questionId: q.id,
        selectedOptions: selected[q.id],
        freeText: freeText[q.id]?.trim() || undefined,
      }));
      await answerUserQuestion(record._id, answers);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View
      style={{
        borderRadius: theme.radius,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface,
        padding: 12,
        gap: 12,
      }}
    >
      {record.title && (
        <Text style={{ fontSize: 14, fontWeight: "700", color: theme.colors.text }}>
          {record.title}
        </Text>
      )}
      {record.questions.map((q) => (
        <View key={q.id} style={{ gap: 8 }}>
          <Text style={{ fontSize: 13.5, fontWeight: "600", color: theme.colors.text }}>
            {q.question}
          </Text>
          {q.options && q.options.length > 0 && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {q.options.map((opt) => {
                const isSelected = (selected[q.id] ?? []).includes(opt);
                return (
                  <Pressable
                    key={opt}
                    onPress={() => toggleOption(q.id, opt, q.multiSelect)}
                    style={{
                      borderRadius: theme.radiusSm,
                      borderWidth: 1,
                      borderColor: isSelected
                        ? theme.colors.primary
                        : theme.colors.border,
                      backgroundColor: isSelected
                        ? theme.colors.primary
                        : theme.colors.background,
                      paddingHorizontal: 10,
                      paddingVertical: 7,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12.5,
                        color: isSelected
                          ? theme.colors.primaryForeground
                          : theme.colors.text,
                        fontWeight: isSelected ? "600" : "400",
                      }}
                    >
                      {opt}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          {(q.allowFreeText || !q.options?.length) && (
            <TextInput
              value={freeText[q.id] ?? ""}
              onChangeText={(txt) =>
                setFreeText((prev) => ({ ...prev, [q.id]: txt }))
              }
              placeholder="Your answer..."
              placeholderTextColor={theme.colors.mutedText}
              style={{
                borderRadius: theme.radiusSm,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.background,
                color: theme.colors.text,
                paddingHorizontal: 10,
                paddingVertical: 8,
                fontSize: 13.5,
              }}
            />
          )}
        </View>
      ))}
      <Pressable
        disabled={busy}
        onPress={() => void handleSubmit()}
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
          Submit
        </Text>
      </Pressable>
    </View>
  );
}
