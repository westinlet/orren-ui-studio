import React, { useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useOrren } from "../../context/orren-provider";
import type {
  OrrenFeedbackRating,
  OrrenUserQuestionAnswerItem,
  OrrenUserQuestionItem,
  OrrenUserQuestionRecord,
} from "../../types";

export interface OrrenUserQuestionCardProps {
  record: OrrenUserQuestionRecord;
}

interface NormalizedQuestionItem {
  id: string;
  question: string;
  options: string[];
  multiSelect: boolean;
  allowFreeText: boolean;
}

export function parseNativeUserQuestions(
  record: OrrenUserQuestionRecord
): NormalizedQuestionItem[] {
  let rawItems: unknown = Array.isArray(record.questions)
    ? record.questions
    : null;
  if (!rawItems && typeof record.questionsJson === "string" && record.questionsJson.trim()) {
    try {
      rawItems = JSON.parse(record.questionsJson) as unknown;
    } catch {
      rawItems = [];
    }
  }
  if (!Array.isArray(rawItems)) return [];

  const normalized: NormalizedQuestionItem[] = [];
  for (let i = 0; i < rawItems.length; i += 1) {
    const item = rawItems[i] as Partial<OrrenUserQuestionItem> | null;
    if (!item || typeof item !== "object") continue;
    const id =
      typeof item.id === "string" && item.id.trim()
        ? item.id.trim()
        : `q_${i + 1}`;
    const question =
      typeof item.question === "string" ? item.question : "";
    const options = Array.isArray(item.options)
      ? item.options
          .map((opt) =>
            typeof opt === "string"
              ? opt
              : opt && typeof opt === "object" && typeof opt.label === "string"
                ? opt.label
                : ""
          )
          .filter((label) => label.length > 0)
      : [];
    normalized.push({
      id,
      question,
      options,
      multiSelect: Boolean(item.multiSelect ?? item.allowMultiple),
      allowFreeText: Boolean(
        item.allowFreeText ?? item.allowOther ?? options.length === 0
      ),
    });
  }
  return normalized;
}

function FeedbackRequestCard({ record }: OrrenUserQuestionCardProps) {
  const { theme, answerUserQuestion } = useOrren();
  const [rating, setRating] = useState<OrrenFeedbackRating | null>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  const promptText =
    record.prompt ||
    record.question ||
    record.description ||
    record.title ||
    "How helpful was this response?";

  const handleSubmit = async () => {
    if (!rating || busy) return;
    setBusy(true);
    try {
      await answerUserQuestion(record.questionId || record._id, [], {
        action: "answer",
        feedback: {
          rating,
          ...(comment.trim() ? { comment: comment.trim() } : {}),
        },
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDismiss = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await answerUserQuestion(record.questionId || record._id, [], {
        action: "dismiss",
      });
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
        gap: 10,
      }}
    >
      <Text style={{ fontSize: 14, fontWeight: "700", color: theme.colors.text }}>
        {promptText}
      </Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {(["positive", "negative"] as const).map((option) => {
          const isSelected = rating === option;
          return (
            <Pressable
              key={option}
              disabled={busy}
              onPress={() => setRating(option)}
              style={{
                borderRadius: theme.radiusSm,
                borderWidth: 1,
                borderColor: isSelected
                  ? theme.colors.primary
                  : theme.colors.border,
                backgroundColor: isSelected
                  ? theme.colors.primary
                  : theme.colors.background,
                paddingHorizontal: 12,
                paddingVertical: 7,
              }}
            >
              <Text
                style={{
                  fontSize: 12.5,
                  fontWeight: isSelected ? "600" : "400",
                  color: isSelected
                    ? theme.colors.primaryForeground
                    : theme.colors.text,
                }}
              >
                {option === "positive" ? "Helpful" : "Needs improvement"}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={comment}
        onChangeText={setComment}
        placeholder="Optional comment..."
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
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pressable
          disabled={busy || !rating}
          onPress={() => void handleSubmit()}
          style={{
            backgroundColor: theme.colors.primary,
            opacity: busy || !rating ? 0.5 : 1,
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
            Submit feedback
          </Text>
        </Pressable>
        <Pressable
          disabled={busy}
          onPress={() => void handleDismiss()}
          style={{
            borderRadius: theme.radiusSm,
            borderWidth: 1,
            borderColor: theme.colors.border,
            paddingHorizontal: 12,
            paddingVertical: 8,
          }}
        >
          <Text style={{ fontSize: 13, color: theme.colors.mutedText }}>
            Dismiss
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export function OrrenUserQuestionCard({ record }: OrrenUserQuestionCardProps) {
  const { theme, answerUserQuestion } = useOrren();
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [otherText, setOtherText] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const questions = useMemo(() => parseNativeUserQuestions(record), [record]);

  if (record.kind === "feedback_request") {
    return <FeedbackRequestCard record={record} />;
  }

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
      const answers: OrrenUserQuestionAnswerItem[] = questions.map((q) => ({
        questionId: q.id,
        selectedOptions: selected[q.id],
        otherText: otherText[q.id]?.trim() || undefined,
      }));
      await answerUserQuestion(record.questionId || record._id, answers);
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
      {questions.map((q) => (
        <View key={q.id} style={{ gap: 8 }}>
          <Text style={{ fontSize: 13.5, fontWeight: "600", color: theme.colors.text }}>
            {q.question}
          </Text>
          {q.options.length > 0 && (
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
          {(q.allowFreeText || q.options.length === 0) && (
            <TextInput
              value={otherText[q.id] ?? ""}
              onChangeText={(txt) =>
                setOtherText((prev) => ({ ...prev, [q.id]: txt }))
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
