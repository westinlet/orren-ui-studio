"use client";

import React, { useMemo, useState } from "react";
import { Bot, Check, Loader2, Search } from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import type { OrrenAgentInfo } from "../../types";
import { cn } from "../../lib/utils";

export interface OrrenAgentListProps {
  className?: string;
  title?: string;
  showSearch?: boolean;
  onSelectAgent?: (agent: OrrenAgentInfo) => void;
}

export function OrrenAgentList({
  className,
  title = "Agents",
  showSearch = true,
  onSelectAgent,
}: OrrenAgentListProps) {
  const {
    agents,
    selectedAgentId,
    switchingAgent,
    isRunning,
    readOnly,
    selectAgent,
  } = useOrren();

  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return agents;
    return agents.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.description || "").toLowerCase().includes(q) ||
        (a.model || "").toLowerCase().includes(q)
    );
  }, [agents, query]);

  const handleSelect = async (agent: OrrenAgentInfo) => {
    if (readOnly || isRunning || switchingAgent) return;
    await selectAgent(agent._id);
    onSelectAgent?.(agent);
  };

  return (
    <aside className={cn("orren-agent-list", className)}>
      <div className="orren-session-list-top">
        <span className="orren-session-list-title">{title}</span>
        {switchingAgent && (
          <Loader2 size={13} className="orren-spin orren-muted-icon" />
        )}
      </div>

      {showSearch && agents.length > 4 && (
        <div className="orren-search-wrap">
          <Search size={13} className="orren-search-icon" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter agents…"
            className="orren-search-input"
          />
        </div>
      )}

      <div className="orren-session-items">
        {filtered.length === 0 ? (
          <div className="orren-empty-sessions">
            <Bot size={18} />
            <span>No agents available</span>
          </div>
        ) : (
          filtered.map((agent) => {
            const active = agent._id === selectedAgentId;
            return (
              <button
                key={agent._id}
                type="button"
                disabled={readOnly || isRunning || switchingAgent}
                onClick={() => void handleSelect(agent)}
                className={cn(
                  "orren-agent-item",
                  active && "orren-agent-item-active"
                )}
              >
                <div className="orren-avatar orren-avatar-agent orren-avatar-sm">
                  {agent.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={agent.avatarUrl}
                      alt={agent.name}
                      className="orren-avatar-img"
                    />
                  ) : (
                    <Bot size={13} />
                  )}
                </div>
                <div className="orren-agent-item-body">
                  <div className="orren-agent-item-name">{agent.name}</div>
                  {(agent.description || agent.model) && (
                    <div className="orren-agent-item-sub">
                      {agent.description || agent.model}
                    </div>
                  )}
                </div>
                {active && (
                  <Check size={14} className="orren-agent-item-check" />
                )}
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
