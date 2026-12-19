"use client";

import React from "react";
import { ChevronDown, Coins, X } from "lucide-react";
import type { OrrenTokenUsageDisplay } from "../../types";
import { cn, formatTokens } from "../../lib/utils";

export interface OrrenTokenBadgeProps {
  mode: OrrenTokenUsageDisplay;
  inputTokens?: number;
  cachedInputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  totalCostUsd?: number;
  uncachedInputCostUsd?: number;
  cachedInputCostUsd?: number;
  cacheWriteCostUsd?: number;
  outputCostUsd?: number;
  costSource?: "provider" | "custom" | "catalog" | "unpriced";
  className?: string;
}

function formatBadgeUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return "$0.00";
  if (amount < 0.0001) return "<$0.0001";
  if (amount < 0.01) return `$${amount.toFixed(4)}`;
  if (amount < 1) return `$${amount.toFixed(3)}`;
  return `$${amount.toFixed(2)}`;
}

function formatTooltipUsd(amount?: number): string {
  if (amount === undefined || !Number.isFinite(amount) || amount <= 0) {
    return "$0.0000";
  }
  if (amount < 0.01) return `$${amount.toFixed(5)}`;
  if (amount < 1) return `$${amount.toFixed(4)}`;
  return `$${amount.toFixed(2)}`;
}

export function OrrenTokenBadge({
  mode,
  inputTokens = 0,
  cachedInputTokens = 0,
  outputTokens = 0,
  totalTokens,
  totalCostUsd,
  uncachedInputCostUsd,
  cachedInputCostUsd,
  cacheWriteCostUsd,
  outputCostUsd,
  costSource,
  className,
}: OrrenTokenBadgeProps) {
  const dialogRef = React.useRef<HTMLDialogElement>(null);
  if (mode === "hidden") return null;
  const computedTotal = totalTokens ?? inputTokens + outputTokens;
  const hasCost =
    typeof totalCostUsd === "number" && Number.isFinite(totalCostUsd);
  const unpriced = costSource === "unpriced";
  if (!computedTotal && !inputTokens && !outputTokens && !hasCost && !unpriced) return null;

  const label = (
    <>
      <Coins size={12} aria-hidden="true" />
      <span>
        {computedTotal > 0 && <>{formatTokens(computedTotal)} tokens</>}
        {(hasCost || unpriced) && computedTotal > 0 && " · "}
        {unpriced ? "Unpriced" : hasCost ? formatBadgeUsd(totalCostUsd) : null}
      </span>
    </>
  );

  if (mode === "total") {
    return <span className={cn("orren-token-badge", className)}>{label}</span>;
  }

  const prices = [
    ["Uncached input", uncachedInputCostUsd],
    ["Cache read", cachedInputCostUsd],
    ["Cache write", cacheWriteCostUsd],
    ["Output", outputCostUsd],
  ] as const;
  const source = costSource === "provider" ? "Provider billed"
    : costSource === "custom" ? "Custom pricing"
    : costSource === "catalog" ? "Catalog estimate" : "Cost";

  return (
    <div className={cn("orren-usage", className)}>
      <button
        className="orren-token-badge"
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
      >
        {label}
        <ChevronDown size={12} aria-hidden="true" />
      </button>
      <dialog
        ref={dialogRef}
        className="orren-usage-dialog"
        aria-label="Token usage"
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className="orren-usage-heading">
          <strong>Token usage</strong>
          <button type="button" className="orren-icon-btn" aria-label="Close usage" onClick={() => dialogRef.current?.close()}>
            <X size={15} />
          </button>
        </div>
        <dl>
          <dt>Input</dt><dd>{inputTokens.toLocaleString("en-US")}</dd>
          {cachedInputTokens > 0 && (
            <><dt>Of which cached</dt><dd>{cachedInputTokens.toLocaleString("en-US")}</dd></>
          )}
          <dt>Output</dt><dd>{outputTokens.toLocaleString("en-US")}</dd>
          <dt>Total tokens</dt><dd>{computedTotal.toLocaleString("en-US")}</dd>
          {unpriced ? (
            <><dt>Cost</dt><dd>Unpriced</dd></>
          ) : hasCost && (
            <>
              <dt>{source}</dt><dd>{formatTooltipUsd(totalCostUsd)}</dd>
              {prices.map(([name, value]) =>
                typeof value === "number" && Number.isFinite(value) && value > 0 ? (
                  <React.Fragment key={name}>
                    <dt>{name}</dt><dd>{formatTooltipUsd(value)}</dd>
                  </React.Fragment>
                ) : null
              )}
            </>
          )}
        </dl>
      </dialog>
    </div>
  );
}
