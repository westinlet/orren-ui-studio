import React, { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useOrren } from "../../context/orren-provider";
import type { OrrenFeedbackRating } from "../../types";

export interface OrrenMessageFeedbackBarProps {
  stepId: string;
}

export function OrrenMessageFeedbackBar({ stepId }: OrrenMessageFeedbackBarProps) {
  const { config, theme, submitFeedback } = useOrren();
  const [rating, setRating] = useState<OrrenFeedbackRating | null>(null);
  const [showComment, setShowComment] = useState(false);
  const [comment, setComment] = useState("");
  const [saved, setSaved] = useState(false);

  if (!config.behavior.allowMessageFeedback) return null;

  const choose = async (next: OrrenFeedbackRating) => {
    setRating(next);
    if (next === "negative") {
      setShowComment(true);
    } else {
      await submitFeedback({ rating: next, stepId });
      setSaved(true);
    }
  };

  const sendComment = async () => {
    if (!rating) return;
    await submitFeedback({
      rating,
      stepId,
      comment: comment.trim() || undefined,
    });
    setShowComment(false);
    setSaved(true);
  };

  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Pressable
          onPress={() => void choose("positive")}
          accessibilityLabel="Helpful"
          style={{
            paddingHorizontal: 7,
            paddingVertical: 3,
            borderRadius: 6,
            borderWidth: 1,
            borderColor: rating === "positive" ? theme.colors.primary : theme.colors.border,
          }}
        >
          <Text
            style={{
              fontSize: 11.5,
              color: rating === "positive" ? theme.colors.primary : theme.colors.mutedText,
            }}
          >
            Helpful
          </Text>
        </Pressable>
        <Pressable
          onPress={() => void choose("negative")}
          accessibilityLabel="Not helpful"
          style={{
            paddingHorizontal: 7,
            paddingVertical: 3,
            borderRadius: 6,
            borderWidth: 1,
            borderColor: rating === "negative" ? "#ef4444" : theme.colors.border,
          }}
        >
          <Text
            style={{
              fontSize: 11.5,
              color: rating === "negative" ? "#ef4444" : theme.colors.mutedText,
            }}
          >
            Not helpful
          </Text>
        </Pressable>
        {saved && (
          <Text style={{ fontSize: 11, color: theme.colors.mutedText }}>
            Saved
          </Text>
        )}
      </View>

      {showComment && (
        <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder="Optional note..."
            placeholderTextColor={theme.colors.mutedText}
            style={{
              flex: 1,
              borderRadius: theme.radiusSm,
              borderWidth: 1,
              borderColor: theme.colors.border,
              color: theme.colors.text,
              paddingHorizontal: 8,
              paddingVertical: 6,
              fontSize: 12.5,
            }}
          />
          <Pressable
            onPress={() => void sendComment()}
            style={{
              backgroundColor: theme.colors.primary,
              borderRadius: theme.radiusSm,
              paddingHorizontal: 10,
              paddingVertical: 7,
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: "600",
                color: theme.colors.primaryForeground,
              }}
            >
              Send
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

export function OrrenFeedbackCard({
  onSubmitted,
}: {
  onSubmitted?: () => void;
}) {
  const { theme, submitFeedback } = useOrren();
  const [rating, setRating] = useState<OrrenFeedbackRating | null>(null);
  const [comment, setComment] = useState("");
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (!rating) return;
    await submitFeedback({ rating, comment: comment.trim() || undefined });
    setDone(true);
    onSubmitted?.();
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
        {done ? "Thanks for your feedback" : "Rate this session"}
      </Text>
      {!done && (
        <>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {(["positive", "negative"] as const).map((r) => (
              <Pressable
                key={r}
                onPress={() => setRating(r)}
                style={{
                  borderRadius: theme.radiusSm,
                  borderWidth: 1,
                  borderColor:
                    rating === r ? theme.colors.primary : theme.colors.border,
                  backgroundColor:
                    rating === r ? theme.colors.primary : theme.colors.background,
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                }}
              >
                <Text
                  style={{
                    fontSize: 12.5,
                    color:
                      rating === r
                        ? theme.colors.primaryForeground
                        : theme.colors.text,
                    fontWeight: "600",
                  }}
                >
                  {r === "positive" ? "Helpful" : "Needs work"}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder="Share details (optional)"
            placeholderTextColor={theme.colors.mutedText}
            multiline
            style={{
              borderRadius: theme.radiusSm,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.background,
              color: theme.colors.text,
              padding: 8,
              minHeight: 56,
              fontSize: 13,
            }}
          />
          <Pressable
            disabled={!rating}
            onPress={() => void submit()}
            style={{
              alignSelf: "flex-start",
              opacity: rating ? 1 : 0.5,
              backgroundColor: theme.colors.primary,
              borderRadius: theme.radiusSm,
              paddingHorizontal: 14,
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
              Submit feedback
            </Text>
          </Pressable>
        </>
      )}
    </View>
  );
}
