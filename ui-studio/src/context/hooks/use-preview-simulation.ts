import { useCallback, useEffect } from "react";
import {
  ORREN_SAMPLE_SESSIONS,
  type OrrenAgentInfo,
  type OrrenEmbedConfig,
  type OrrenLiveToolCall,
  type OrrenMessageQueueState,
  type OrrenStep,
} from "../../types";

export interface UsePreviewSimulationParams {
  activeSessionId: string | null;
  selectedAgent: OrrenAgentInfo | null;
  config: OrrenEmbedConfig;
  stepsLength: number;
  simTimersRef: React.MutableRefObject<ReturnType<typeof setTimeout>[]>;
  previewQueueMapRef: React.MutableRefObject<Record<string, OrrenMessageQueueState>>;
  runPreviewSimulationRef: React.MutableRefObject<
    ((promptText?: string, newSessionId?: string) => void) | null
  >;
  clearSimTimers: () => void;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  setActiveSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  setSteps: React.Dispatch<React.SetStateAction<OrrenStep[]>>;
  setPreviewStepsMap: React.Dispatch<React.SetStateAction<Record<string, OrrenStep[]>>>;
  setIsRunning: React.Dispatch<React.SetStateAction<boolean>>;
  setStreamingThinking: React.Dispatch<React.SetStateAction<string>>;
  setStreamingText: React.Dispatch<React.SetStateAction<string>>;
  setLiveTools: React.Dispatch<React.SetStateAction<OrrenLiveToolCall[]>>;
  setPreviewQueueMap: React.Dispatch<
    React.SetStateAction<Record<string, OrrenMessageQueueState>>
  >;
  setMessageQueue: React.Dispatch<React.SetStateAction<OrrenMessageQueueState>>;
}

const THINKING_CHUNKS = [
  "Analyzing the request and identifying which telemetry tools are needed… ",
  "I'll query deployment health metrics across regions and compare p95 latency against the 7-day baseline.",
];

const TEXT_CHUNKS = [
  "All **14 production agent deployments** are healthy.\n\n",
  "- **Global p95 Latency:** `412ms` (**-14%** vs last week)\n",
  "- **Success Rate:** **99.94%** across 48,210 turns\n",
  "- **Top Performing Region:** `us-east-1` (`318ms` median)\n\n",
  "Everything is operating well within your SLA targets.",
];

function buildCompletedPreviewSteps(
  now: number,
  stepsLength: number,
  activeSpeakerId: string,
  activeSpeakerName: string
): OrrenStep[] {
  const argsJson = JSON.stringify(
    { environment: "production", window: "7d", metric: "p95_ms" },
    null,
    2
  );
  const resultJson = JSON.stringify(
    { activeDeployments: 14, p95Ms: 412, successRatePct: 99.94 },
    null,
    2
  );
  return [
    {
      _id: `sim_think_${now}`,
      sequence: stepsLength + 2,
      kind: "thinking",
      agentId: activeSpeakerId,
      agentName: activeSpeakerName,
      content: THINKING_CHUNKS.join(""),
      createdAt: Date.now(),
    },
    {
      _id: `sim_tool_${now}`,
      sequence: stepsLength + 3,
      kind: "tool_call",
      agentId: activeSpeakerId,
      agentName: activeSpeakerName,
      toolCallId: `sim_tc_${now}`,
      toolName: "telemetry.query_deployments",
      toolArgs: argsJson,
      toolResult: resultJson,
      isError: false,
      createdAt: Date.now(),
    },
    {
      _id: `sim_asst_${now}`,
      sequence: stepsLength + 4,
      kind: "assistant_text",
      agentId: activeSpeakerId,
      agentName: activeSpeakerName,
      content: TEXT_CHUNKS.join(""),
      inputTokens: 1480,
      outputTokens: 214,
      totalTokens: 1694,
      createdAt: Date.now(),
    },
  ];
}

export function usePreviewSimulation(params: UsePreviewSimulationParams) {
  const {
    activeSessionId,
    selectedAgent,
    config,
    stepsLength,
    simTimersRef,
    previewQueueMapRef,
    runPreviewSimulationRef,
    clearSimTimers,
    setError,
    setActiveSessionId,
    setSteps,
    setPreviewStepsMap,
    setIsRunning,
    setStreamingThinking,
    setStreamingText,
    setLiveTools,
    setPreviewQueueMap,
    setMessageQueue,
  } = params;

  const runPreviewSimulation = useCallback(
    (promptText?: string, newSessionId?: string) => {
      clearSimTimers();
      setError(null);

      let targetSessionId = newSessionId ?? activeSessionId;
      if (!targetSessionId) {
        targetSessionId = ORREN_SAMPLE_SESSIONS[0]!._id;
        setActiveSessionId(targetSessionId);
      }

      const activeSpeakerName =
        selectedAgent?.name || config.identity.agentName || "Assistant";
      const activeSpeakerId = selectedAgent?._id || "sample_agent_rev";
      const now = Date.now();
      const userStep: OrrenStep = {
        _id: `sim_user_${now}`,
        sequence: stepsLength + 1,
        kind: "user_message",
        content:
          promptText?.trim() ||
          "Check our active customer deployments and summarize latency trends.",
        createdAt: now,
      };

      setSteps((prev) => {
        const next = [...prev, userStep];
        setPreviewStepsMap((m) => ({ ...m, [targetSessionId!]: next }));
        return next;
      });
      setIsRunning(true);
      setStreamingThinking("");
      setStreamingText("");
      setLiveTools([]);

      let delay = 250;
      const schedule = (fn: () => void, ms: number) => {
        delay += ms;
        simTimersRef.current.push(setTimeout(fn, delay));
      };

      for (const chunk of THINKING_CHUNKS) {
        schedule(() => setStreamingThinking((p) => p + chunk), 280);
      }

      const toolArgs = { environment: "production", window: "7d", metric: "p95_ms" };
      schedule(() => {
        setLiveTools([
          { toolCallId: `sim_tc_${now}`, toolName: "telemetry.query_deployments", args: toolArgs, done: false },
        ]);
      }, 320);

      schedule(() => {
        setLiveTools([
          {
            toolCallId: `sim_tc_${now}`,
            toolName: "telemetry.query_deployments",
            args: toolArgs,
            result: JSON.stringify(
              { activeDeployments: 14, p95Ms: 412, successRatePct: 99.94 },
              null,
              2
            ),
            isError: false,
            done: true,
          },
        ]);
      }, 700);

      for (const chunk of TEXT_CHUNKS) {
        schedule(() => setStreamingText((p) => p + chunk), 240);
      }

      schedule(() => {
        const completed = buildCompletedPreviewSteps(
          now,
          stepsLength,
          activeSpeakerId,
          activeSpeakerName
        );
        setSteps((prev) => {
          const next = [...prev, ...completed];
          setPreviewStepsMap((m) => ({ ...m, [targetSessionId!]: next }));
          return next;
        });
        setIsRunning(false);
        setStreamingThinking("");
        setStreamingText("");
        setLiveTools([]);

        if (targetSessionId) {
          const currentQueue = previewQueueMapRef.current[targetSessionId];
          if (currentQueue && !currentQueue.paused && currentQueue.items.length > 0) {
            const [nextItem, ...restItems] = currentQueue.items;
            const updatedQueue: OrrenMessageQueueState = {
              paused: false,
              pauseReason: null,
              items: restItems.map((it, idx) => ({ ...it, orderIndex: idx })),
            };
            setPreviewQueueMap((prev) => ({ ...prev, [targetSessionId!]: updatedQueue }));
            setMessageQueue(updatedQueue);
            if (nextItem) {
              simTimersRef.current.push(
                setTimeout(() => runPreviewSimulationRef.current?.(nextItem.content), 250)
              );
            }
          }
        }
      }, 300);
    },
    [
      activeSessionId,
      clearSimTimers,
      config.identity.agentName,
      previewQueueMapRef,
      runPreviewSimulationRef,
      selectedAgent,
      setActiveSessionId,
      setError,
      setIsRunning,
      setLiveTools,
      setMessageQueue,
      setPreviewQueueMap,
      setPreviewStepsMap,
      setSteps,
      setStreamingText,
      setStreamingThinking,
      simTimersRef,
      stepsLength,
    ]
  );

  useEffect(() => {
    runPreviewSimulationRef.current = runPreviewSimulation;
  }, [runPreviewSimulation, runPreviewSimulationRef]);

  const simulateStream = useCallback(() => {
    runPreviewSimulation();
  }, [runPreviewSimulation]);

  return { runPreviewSimulation, simulateStream };
}
