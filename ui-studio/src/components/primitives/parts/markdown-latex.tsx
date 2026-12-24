import React from "react";

const LATEX_SYMBOLS: Record<string, string> = {
  // Arrows
  rightarrow: "→",
  to: "→",
  leftarrow: "←",
  gets: "←",
  leftrightarrow: "↔",
  Rightarrow: "⇒",
  implies: "⇒",
  Leftarrow: "⇐",
  Leftrightarrow: "⇔",
  iff: "⇔",
  uparrow: "↑",
  downarrow: "↓",
  updownarrow: "↕",
  Uparrow: "⇑",
  Downarrow: "⇓",
  mapsto: "↦",
  longmapsto: "↦",
  longrightarrow: "⟶",
  longleftarrow: "⟵",
  longleftrightarrow: "⟷",
  Longrightarrow: "⟹",
  Longleftarrow: "⟸",
  Longleftrightarrow: "⟺",
  nearrow: "↗",
  searrow: "↘",
  swarrow: "↙",
  nwarrow: "↖",
  hookrightarrow: "↪",
  hookleftarrow: "↩",
  // Relations
  le: "≤",
  leq: "≤",
  ge: "≥",
  geq: "≥",
  neq: "≠",
  ne: "≠",
  approx: "≈",
  equiv: "≡",
  sim: "∼",
  simeq: "≃",
  cong: "≅",
  propto: "∝",
  ll: "≪",
  gg: "≫",
  prec: "≺",
  succ: "≻",
  subset: "⊂",
  supset: "⊃",
  subseteq: "⊆",
  supseteq: "⊇",
  in: "∈",
  notin: "∉",
  ni: "∋",
  perp: "⊥",
  parallel: "∥",
  mid: "∣",
  // Operators & symbols
  times: "×",
  cdot: "·",
  div: "÷",
  pm: "±",
  mp: "∓",
  oplus: "⊕",
  otimes: "⊗",
  circ: "∘",
  bullet: "•",
  star: "⋆",
  ast: "∗",
  cap: "∩",
  cup: "∪",
  setminus: "∖",
  wedge: "∧",
  vee: "∨",
  land: "∧",
  lor: "∨",
  neg: "¬",
  lnot: "¬",
  forall: "∀",
  exists: "∃",
  nexists: "∄",
  emptyset: "∅",
  varnothing: "∅",
  nabla: "∇",
  partial: "∂",
  infty: "∞",
  sum: "∑",
  prod: "∏",
  int: "∫",
  iint: "∬",
  iiint: "∭",
  oint: "∮",
  angle: "∠",
  degree: "°",
  prime: "′",
  dagger: "†",
  ddagger: "‡",
  ell: "ℓ",
  hbar: "ℏ",
  Re: "ℜ",
  Im: "ℑ",
  aleph: "ℵ",
  checkmark: "✓",
  // Dots & spaces
  dots: "…",
  ldots: "…",
  cdots: "⋯",
  vdots: "⋮",
  ddots: "⋱",
  quad: "\u2003",
  qquad: "\u2003\u2003",
  // Greek lowercase
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ϵ",
  varepsilon: "ε",
  zeta: "ζ",
  eta: "η",
  theta: "θ",
  vartheta: "ϑ",
  iota: "ι",
  kappa: "κ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  pi: "π",
  varpi: "ϖ",
  rho: "ρ",
  varrho: "ϱ",
  sigma: "σ",
  varsigma: "ς",
  tau: "τ",
  upsilon: "υ",
  phi: "ϕ",
  varphi: "φ",
  chi: "χ",
  psi: "ψ",
  omega: "ω",
  // Greek uppercase
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Xi: "Ξ",
  Pi: "Π",
  Sigma: "Σ",
  Upsilon: "Υ",
  Phi: "Φ",
  Psi: "Ψ",
  Omega: "Ω",
};

const LATEX_BLACKBOARD: Record<string, string> = {
  A: "𝔸", B: "𝔹", C: "ℂ", D: "𝔻", E: "𝔼", F: "𝔽", G: "𝔾",
  H: "ℍ", I: "𝕀", J: "𝕁", K: "𝕂", L: "𝕃", M: "𝕄", N: "ℕ",
  O: "𝕆", P: "ℙ", Q: "ℚ", R: "ℝ", S: "𝕊", T: "𝕋", U: "𝕌",
  V: "𝕍", W: "𝕎", X: "𝕏", Y: "𝕐", Z: "ℤ",
};

const LATEX_OPERATORS = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc",
  "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh",
  "log", "ln", "lg", "exp", "lim", "limsup", "liminf",
  "sup", "inf", "max", "min", "arg", "det", "dim", "gcd", "ker", "Pr", "mod",
]);

const LATEX_NOOP_COMMANDS = new Set([
  "displaystyle", "textstyle", "scriptstyle", "limits", "nolimits",
  "left", "right", "big", "Big", "bigg", "Bigg",
  "bigl", "bigr", "Bigl", "Bigr", "biggl", "biggr", "Biggl", "Biggr",
]);

function readLatexGroup(
  src: string,
  start: number
): { content: string; next: number } {
  let i = start;
  while (i < src.length && src[i] === " ") i++;
  if (i >= src.length) return { content: "", next: i };
  if (src[i] === "{") {
    let depth = 1;
    let j = i + 1;
    while (j < src.length && depth > 0) {
      if (src[j] === "\\") {
        j += 2;
        continue;
      }
      if (src[j] === "{") depth++;
      else if (src[j] === "}") depth--;
      j++;
    }
    return {
      content: src.slice(i + 1, depth === 0 ? j - 1 : j),
      next: j,
    };
  }
  if (src[i] === "\\") {
    const m = src.slice(i).match(/^\\(?:[a-zA-Z]+|[^a-zA-Z])/);
    if (m) return { content: m[0]!, next: i + m[0]!.length };
  }
  return { content: src[i]!, next: i + 1 };
}

interface LatexCommandResult {
  next: number;
  text?: string;
  node?: React.ReactNode;
}

function resolveLatexCommand(
  cmd: string,
  expr: string,
  start: number,
  depth: number,
  nextKey: () => number
): LatexCommandResult {
  let i = start;

  if (cmd === "frac" || cmd === "dfrac" || cmd === "tfrac") {
    const num = readLatexGroup(expr, i);
    const den = readLatexGroup(expr, num.next);
    return {
      next: den.next,
      node: (
        <span key={nextKey()} className="orren-math-frac">
          <span className="orren-math-num">
            {renderLatexNodes(num.content, depth + 1)}
          </span>
          <span className="orren-math-den">
            {renderLatexNodes(den.content, depth + 1)}
          </span>
        </span>
      ),
    };
  }

  if (cmd === "sqrt") {
    let rootIdx: string | null = null;
    if (expr[i] === "[") {
      const closeBracket = expr.indexOf("]", i + 1);
      if (closeBracket !== -1) {
        rootIdx = expr.slice(i + 1, closeBracket);
        i = closeBracket + 1;
      }
    }
    const body = readLatexGroup(expr, i);
    return {
      next: body.next,
      node: (
        <span key={nextKey()} className="orren-math-sqrt">
          {rootIdx && (
            <sup className="orren-math-root-idx">
              {renderLatexNodes(rootIdx, depth + 1)}
            </sup>
          )}
          <span aria-hidden="true">√</span>
          <span className="orren-math-radicand">
            {renderLatexNodes(body.content, depth + 1)}
          </span>
        </span>
      ),
    };
  }

  if (cmd === "text" || cmd === "textrm" || cmd === "mathrm" || cmd === "operatorname") {
    const grp = readLatexGroup(expr, i);
    return {
      next: grp.next,
      node: (
        <span key={nextKey()} className="orren-math-rm">
          {grp.content}
        </span>
      ),
    };
  }

  if (cmd === "mathbf" || cmd === "textbf" || cmd === "boldsymbol" || cmd === "bm") {
    const grp = readLatexGroup(expr, i);
    return {
      next: grp.next,
      node: (
        <strong key={nextKey()}>
          {renderLatexNodes(grp.content, depth + 1)}
        </strong>
      ),
    };
  }

  if (cmd === "mathit" || cmd === "textit") {
    const grp = readLatexGroup(expr, i);
    return {
      next: grp.next,
      node: (
        <em key={nextKey()}>
          {renderLatexNodes(grp.content, depth + 1)}
        </em>
      ),
    };
  }

  if (cmd === "texttt" || cmd === "mathtt") {
    const grp = readLatexGroup(expr, i);
    return {
      next: grp.next,
      node: (
        <code key={nextKey()} className="orren-inline-code">
          {grp.content}
        </code>
      ),
    };
  }

  if (cmd === "mathbb") {
    const grp = readLatexGroup(expr, i);
    const text = grp.content
      .split("")
      .map((c) => LATEX_BLACKBOARD[c] ?? c)
      .join("");
    return { next: grp.next, text };
  }

  if (cmd === "hat" || cmd === "bar" || cmd === "overline" || cmd === "vec" || cmd === "tilde") {
    const grp = readLatexGroup(expr, i);
    const combining =
      cmd === "hat"
        ? "\u0302"
        : cmd === "vec"
          ? "\u20D7"
          : cmd === "tilde"
            ? "\u0303"
            : "\u0304";
    return { next: grp.next, text: grp.content + combining };
  }

  if (cmd === "left" || cmd === "right") {
    while (i < expr.length && expr[i] === " ") i++;
    if (expr[i] === ".") {
      i++; // invisible delimiter
    }
    return { next: i };
  }

  if (LATEX_NOOP_COMMANDS.has(cmd)) {
    return { next: i };
  }

  if (cmd in LATEX_SYMBOLS) {
    return { next: i, text: LATEX_SYMBOLS[cmd]! };
  }

  if (LATEX_OPERATORS.has(cmd)) {
    return {
      next: i,
      node: (
        <span key={nextKey()} className="orren-math-op">
          {cmd}
        </span>
      ),
    };
  }

  // Unknown command fallback: render cleanly without raw backslash
  return { next: i, text: cmd };
}

export function renderLatexNodes(expr: string, depth = 0): React.ReactNode[] {
  if (!expr || depth > 8) return [expr];
  const nodes: React.ReactNode[] = [];
  let i = 0;
  let key = 0;
  let buf = "";

  const nextKey = () => key++;
  const flush = () => {
    if (buf) {
      nodes.push(buf);
      buf = "";
    }
  };

  while (i < expr.length) {
    const ch = expr[i]!;

    if (ch === "\\") {
      if (i + 1 >= expr.length) {
        i++;
        break;
      }
      const nextCh = expr[i + 1]!;
      // Escaped single-char commands like \, \; \{ \} \% \\
      if (!/[a-zA-Z]/.test(nextCh)) {
        if (nextCh === "," || nextCh === ";" || nextCh === ":" || nextCh === " ") {
          buf += "\u2009";
        } else if (nextCh === "!") {
          // negative thin space — omit
        } else if (nextCh === "\\") {
          flush();
          nodes.push(<br key={nextKey()} />);
        } else if (nextCh === "|") {
          buf += "∥";
        } else {
          buf += nextCh;
        }
        i += 2;
        continue;
      }

      const cmdMatch = expr.slice(i + 1).match(/^[a-zA-Z]+/);
      const cmd = cmdMatch ? cmdMatch[0]! : "";
      const result = resolveLatexCommand(cmd, expr, i + 1 + cmd.length, depth, nextKey);
      i = result.next;
      if (result.text !== undefined) {
        buf += result.text;
      }
      if (result.node !== undefined) {
        flush();
        nodes.push(result.node);
      }
      continue;
    }

    if (ch === "^" || ch === "_") {
      const grp = readLatexGroup(expr, i + 1);
      i = grp.next;
      flush();
      const Tag = ch === "^" ? "sup" : "sub";
      nodes.push(
        <Tag key={nextKey()} className="orren-math-script">
          {renderLatexNodes(grp.content, depth + 1)}
        </Tag>
      );
      continue;
    }

    if (ch === "{") {
      const grp = readLatexGroup(expr, i);
      i = grp.next;
      flush();
      nodes.push(
        <React.Fragment key={nextKey()}>
          {renderLatexNodes(grp.content, depth + 1)}
        </React.Fragment>
      );
      continue;
    }

    if (ch === "}") {
      i++;
      continue;
    }

    if (ch === "~") {
      buf += "\u00A0";
      i++;
      continue;
    }

    buf += ch;
    i++;
  }

  flush();
  return nodes;
}

export function isLikelyInlineMath(inner: string): boolean {
  const trimmed = inner.trim();
  if (!trimmed) return false;
  // Guard against currency ranges like "$5 to $10" or "$5 million ... $"
  if (/^\d[\d,.\s]*[a-zA-Z]{2,}/.test(trimmed) && !/[\\^_=<>+\-*/]/.test(trimmed)) {
    return false;
  }
  return true;
}
