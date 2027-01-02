import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function createFakeReactHarness() {
  const slots = [];
  let cursor = 0;

  return {
    resetRender() {
      cursor = 0;
    },
    resetAll() {
      slots.length = 0;
      cursor = 0;
    },
    useState(initial) {
      const idx = cursor++;
      if (slots.length <= idx) {
        slots.push(typeof initial === "function" ? initial() : initial);
      }
      const setState = (next) => {
        slots[idx] = typeof next === "function" ? next(slots[idx]) : next;
      };
      return [slots[idx], setState];
    },
  };
}

function findNode(node, predicate) {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findNode(child, predicate);
      if (found) return found;
    }
    return null;
  }
  if (predicate(node)) return node;
  if (typeof node.type === "function") {
    return findNode(node.type(node.props ?? {}), predicate);
  }
  return findNode(node.props?.children, predicate);
}

async function loadWebTaskPlanTray() {
  const entry = path.join(
    rootDir,
    "ui-studio",
    "src",
    "components",
    "primitives",
    "orren-task-plan-tray.tsx"
  );
  const wrapped = await esbuild.build({
    stdin: {
      contents: `
        export { OrrenTaskPlanTray } from ${JSON.stringify(entry)};
        export { __setHarness } from "react";
        export { __setCtx } from "../../context/orren-provider";
      `,
      resolveDir: path.dirname(entry),
      loader: "ts",
    },
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
    jsx: "automatic",
    plugins: [
      {
        name: "stub-web-task-plan-tray-wrap",
        setup(b) {
          b.onResolve(
            { filter: /^(react|react\/jsx-runtime|lucide-react|\.\.\/\.\.\/context\/orren-provider)$/ },
            (args) => ({ path: args.path, namespace: "tp-web-stub" })
          );
          b.onLoad({ filter: /^react$/, namespace: "tp-web-stub" }, () => ({
            contents: `
              let harness = null;
              export function __setHarness(h) { harness = h; }
              export function useState(init) { return harness.useState(init); }
              export default { useState };
            `,
            loader: "js",
          }));
          b.onLoad({ filter: /^react\/jsx-runtime$/, namespace: "tp-web-stub" }, () => ({
            contents: `
              export const Fragment = "Fragment";
              export const jsx = (type, props) => ({ type, props });
              export const jsxs = (type, props) => ({ type, props });
            `,
            loader: "js",
          }));
          b.onLoad({ filter: /^lucide-react$/, namespace: "tp-web-stub" }, () => ({
            contents: `
              const icon = (name) => (props) => ({ type: name, props });
              export const AlertCircle = icon("AlertCircle");
              export const Check = icon("Check");
              export const CheckCircle2 = icon("CheckCircle2");
              export const ChevronDown = icon("ChevronDown");
              export const ChevronUp = icon("ChevronUp");
              export const Circle = icon("Circle");
              export const ListChecks = icon("ListChecks");
              export const Loader2 = icon("Loader2");
              export const Minus = icon("Minus");
              export const Pause = icon("Pause");
              export const PauseCircle = icon("PauseCircle");
              export const X = icon("X");
              export const XCircle = icon("XCircle");
            `,
            loader: "js",
          }));
          b.onLoad({ filter: /orren-provider$/, namespace: "tp-web-stub" }, () => ({
            contents: `
              let ctx = null;
              export function __setCtx(c) { ctx = c; }
              export function useOrren() { return ctx; }
            `,
            loader: "js",
          }));
        },
      },
    ],
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(wrapped.outputFiles[0].text).toString("base64")}`
  );
}

async function loadNativeTaskPlanTray() {
  const entry = path.join(
    rootDir,
    "ui-studio-react-native",
    "src",
    "components",
    "primitives",
    "orren-task-plan-tray.tsx"
  );
  const wrapped = await esbuild.build({
    stdin: {
      contents: `
        export { OrrenTaskPlanTray } from ${JSON.stringify(entry)};
        export { __setHarness } from "react";
        export { __setCtx } from "../../context/orren-provider";
      `,
      resolveDir: path.dirname(entry),
      loader: "ts",
    },
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
    jsx: "automatic",
    plugins: [
      {
        name: "stub-rn-task-plan-tray-wrap",
        setup(b) {
          b.onResolve(
            { filter: /^(react|react\/jsx-runtime|react-native|\.\.\/\.\.\/context\/orren-provider)$/ },
            (args) => ({ path: args.path, namespace: "tp-rn-stub" })
          );
          b.onLoad({ filter: /^react$/, namespace: "tp-rn-stub" }, () => ({
            contents: `
              let harness = null;
              export function __setHarness(h) { harness = h; }
              export function useState(init) { return harness.useState(init); }
              export default { useState };
            `,
            loader: "js",
          }));
          b.onLoad({ filter: /^react\/jsx-runtime$/, namespace: "tp-rn-stub" }, () => ({
            contents: `
              export const Fragment = "Fragment";
              export const jsx = (type, props) => ({ type, props });
              export const jsxs = (type, props) => ({ type, props });
            `,
            loader: "js",
          }));
          b.onLoad({ filter: /^react-native$/, namespace: "tp-rn-stub" }, () => ({
            contents: `
              export const ActivityIndicator = "ActivityIndicator";
              export const Pressable = "Pressable";
              export const Text = "Text";
              export const View = "View";
            `,
            loader: "js",
          }));
          b.onLoad({ filter: /orren-provider$/, namespace: "tp-rn-stub" }, () => ({
            contents: `
              let ctx = null;
              export function __setCtx(c) { ctx = c; }
              export function useOrren() { return ctx; }
            `,
            loader: "js",
          }));
        },
      },
    ],
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(wrapped.outputFiles[0].text).toString("base64")}`
  );
}

const COMPLETED_PLAN = {
  steps: [
    { title: "Set up leads database", status: "completed" },
    { title: "Deliver outreach brief", status: "completed" },
  ],
  updatedAt: 1000,
};

const UPDATED_PLAN = {
  steps: [
    { title: "Create Sunday workflow", status: "in_progress", activeForm: "Creating Sunday workflow" },
    { title: "Verify schedule", status: "pending" },
  ],
  updatedAt: 2000,
};

test("Web OrrenTaskPlanTray stays dismissed when a follow-up starts running, allows dismissing while running, and resets expanded state on newer plans", async () => {
  const { OrrenTaskPlanTray, __setHarness, __setCtx } = await loadWebTaskPlanTray();
  const harness = createFakeReactHarness();
  __setHarness(harness);

  const renderWith = (ctx) => {
    __setCtx({ config: { behavior: { showTaskPlan: true } }, ...ctx });
    harness.resetRender();
    return OrrenTaskPlanTray({});
  };

  // 1. Expand, then dismiss completed plan while idle.
  let tree = renderWith({ activeSessionId: "sess_a", isRunning: false, taskPlan: COMPLETED_PLAN });
  assert.ok(tree, "plan tray should render initially");
  const expandBtn = findNode(tree, (n) => n.props?.className === "orren-plan-toggle-btn");
  assert.ok(expandBtn);
  expandBtn.props.onClick();

  tree = renderWith({ activeSessionId: "sess_a", isRunning: false, taskPlan: COMPLETED_PLAN });
  assert.ok(findNode(tree, (n) => n.props?.className === "orren-plan-body"), "plan tray should expand");

  const dismissBtn = findNode(tree, (n) => n.props?.["aria-label"] === "Dismiss task plan");
  assert.ok(dismissBtn, "dismiss button should render when idle");
  dismissBtn.props.onClick();

  assert.equal(
    renderWith({ activeSessionId: "sess_a", isRunning: false, taskPlan: COMPLETED_PLAN }),
    null,
    "plan tray should be hidden after dismissal"
  );

  // 2. Sending a follow-up sets isRunning=true: dismissed plan must NOT reappear.
  assert.equal(
    renderWith({ activeSessionId: "sess_a", isRunning: true, taskPlan: COMPLETED_PLAN }),
    null,
    "dismissed plan must remain hidden when isRunning flips to true"
  );

  // 3. Switching to another session and returning to sess_a keeps sess_a dismissed.
  assert.ok(
    renderWith({ activeSessionId: "sess_b", isRunning: false, taskPlan: COMPLETED_PLAN }),
    "other session with same timestamp should still render"
  );
  assert.equal(
    renderWith({ activeSessionId: "sess_a", isRunning: true, taskPlan: COMPLETED_PLAN }),
    null,
    "switching back to sess_a must keep its dismissed plan hidden"
  );

  // 4. A genuinely newer taskPlan (updatedAt changes) reappears collapsed and is dismissible while running.
  tree = renderWith({ activeSessionId: "sess_a", isRunning: true, taskPlan: UPDATED_PLAN });
  assert.ok(tree, "newer plan should reappear");
  assert.equal(
    findNode(tree, (n) => n.props?.className === "orren-plan-body"),
    null,
    "newer plan should reappear collapsed after previous dismissal"
  );
  const runningDismissBtn = findNode(tree, (n) => n.props?.["aria-label"] === "Dismiss task plan");
  assert.ok(runningDismissBtn, "dismiss button must remain available while running");
  runningDismissBtn.props.onClick();

  assert.equal(
    renderWith({ activeSessionId: "sess_a", isRunning: true, taskPlan: UPDATED_PLAN }),
    null,
    "dismissing while running should hide the tray immediately"
  );
});

test("React Native OrrenTaskPlanTray stays dismissed when streaming starts and remains dismissible while streaming", async () => {
  const { OrrenTaskPlanTray, __setHarness, __setCtx } = await loadNativeTaskPlanTray();
  const harness = createFakeReactHarness();
  __setHarness(harness);

  const theme = {
    radiusSm: 8,
    colors: {
      primary: "#0f766e",
      border: "#e5e7eb",
      surface: "#ffffff",
      background: "#f9fafb",
      text: "#111827",
      mutedText: "#6b7280",
    },
  };

  const renderWith = (ctx) => {
    __setCtx({ config: { behavior: { showTaskPlan: true } }, theme, ...ctx });
    harness.resetRender();
    return OrrenTaskPlanTray();
  };

  // 1. Dismiss completed plan while idle.
  let tree = renderWith({ activeSessionId: "sess_rn_1", isStreaming: false, taskPlan: COMPLETED_PLAN });
  const dismissBtn = findNode(tree, (n) => n.props?.accessibilityLabel === "Dismiss task plan");
  assert.ok(dismissBtn, "RN dismiss button should render when idle");
  dismissBtn.props.onPress();

  // 2. Flipping isStreaming=true must NOT resurrect the dismissed plan.
  assert.equal(
    renderWith({ activeSessionId: "sess_rn_1", isStreaming: true, taskPlan: COMPLETED_PLAN }),
    null,
    "RN dismissed plan must remain hidden when isStreaming flips to true"
  );

  // 3. A newer plan appears while streaming and is dismissible while streaming.
  tree = renderWith({ activeSessionId: "sess_rn_1", isStreaming: true, taskPlan: UPDATED_PLAN });
  assert.ok(tree, "RN newer plan should render");
  const streamingDismissBtn = findNode(
    tree,
    (n) => n.props?.accessibilityLabel === "Dismiss task plan"
  );
  assert.ok(streamingDismissBtn, "RN dismiss button must remain available while streaming");
  streamingDismissBtn.props.onPress();

  assert.equal(
    renderWith({ activeSessionId: "sess_rn_1", isStreaming: true, taskPlan: UPDATED_PLAN }),
    null,
    "RN tray should hide immediately when dismissed while streaming"
  );
});
