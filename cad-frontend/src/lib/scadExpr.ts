/**
 * scadExpr -- Safe evaluator for OpenSCAD-style numeric expressions.
 *
 * Supports: numbers, variables, + - * / % ^, unary minus, parentheses,
 * and OpenSCAD math functions. Trig works in DEGREES (OpenSCAD convention);
 * inverse trig returns degrees.
 *
 * Used by assemblyParser to resolve parameter-driven transforms
 * (e.g. `translate([0, 0, box_height])`) and by the motion simulation
 * engine to evaluate `// [Motion]` expressions of `t` per frame.
 *
 * compileExpr() parses once into a closure so per-frame evaluation is cheap.
 */

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sin: (x) => Math.sin(x * DEG2RAD),
  cos: (x) => Math.cos(x * DEG2RAD),
  tan: (x) => Math.tan(x * DEG2RAD),
  asin: (x) => Math.asin(x) * RAD2DEG,
  acos: (x) => Math.acos(x) * RAD2DEG,
  atan: (x) => Math.atan(x) * RAD2DEG,
  atan2: (y, x) => Math.atan2(y, x) * RAD2DEG,
  sqrt: Math.sqrt,
  pow: Math.pow,
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  sign: Math.sign,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log10,
};

const CONSTANTS: Record<string, number> = {
  PI: Math.PI,
};

export type Scope = Record<string, number>;
export type CompiledExpr = (scope: Scope) => number;

// ---- Tokenizer ----

type Token =
  | { kind: 'num'; value: number }
  | { kind: 'ident'; value: string }
  | { kind: 'op'; value: string };

function tokenize(src: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) {
      const m = src.slice(i).match(/^\d*\.?\d+(?:[eE][+-]?\d+)?/);
      if (!m) return null;
      tokens.push({ kind: 'num', value: parseFloat(m[0]) });
      i += m[0].length;
      continue;
    }
    if (/[a-zA-Z_$]/.test(ch)) {
      const m = src.slice(i).match(/^[a-zA-Z_$][\w$]*/);
      if (!m) return null;
      tokens.push({ kind: 'ident', value: m[0] });
      i += m[0].length;
      continue;
    }
    if ('+-*/%^(),'.includes(ch)) {
      tokens.push({ kind: 'op', value: ch });
      i++;
      continue;
    }
    return null; // unknown character -- refuse to evaluate
  }
  return tokens;
}

// ---- Recursive-descent parser producing a closure ----

class Parser {
  private pos = 0;
  constructor(private tokens: Token[]) {}

  parse(): CompiledExpr | null {
    const expr = this.parseAdditive();
    if (!expr || this.pos !== this.tokens.length) return null;
    return expr;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private consumeOp(value: string): boolean {
    const t = this.peek();
    if (t && t.kind === 'op' && t.value === value) {
      this.pos++;
      return true;
    }
    return false;
  }

  private parseAdditive(): CompiledExpr | null {
    let left: CompiledExpr | null = this.parseMultiplicative();
    if (!left) return null;
    for (;;) {
      if (this.consumeOp('+')) {
        const right = this.parseMultiplicative();
        if (!right) return null;
        const l: CompiledExpr = left;
        left = (s: Scope) => l(s) + right(s);
      } else if (this.consumeOp('-')) {
        const right = this.parseMultiplicative();
        if (!right) return null;
        const l: CompiledExpr = left;
        left = (s: Scope) => l(s) - right(s);
      } else {
        return left;
      }
    }
  }

  private parseMultiplicative(): CompiledExpr | null {
    let left: CompiledExpr | null = this.parseUnary();
    if (!left) return null;
    for (;;) {
      if (this.consumeOp('*')) {
        const right = this.parseUnary();
        if (!right) return null;
        const l: CompiledExpr = left;
        left = (s: Scope) => l(s) * right(s);
      } else if (this.consumeOp('/')) {
        const right = this.parseUnary();
        if (!right) return null;
        const l: CompiledExpr = left;
        left = (s: Scope) => l(s) / right(s);
      } else if (this.consumeOp('%')) {
        const right = this.parseUnary();
        if (!right) return null;
        const l: CompiledExpr = left;
        left = (s: Scope) => l(s) % right(s);
      } else {
        return left;
      }
    }
  }

  private parseUnary(): CompiledExpr | null {
    if (this.consumeOp('-')) {
      const operand = this.parseUnary();
      if (!operand) return null;
      return (s) => -operand(s);
    }
    if (this.consumeOp('+')) {
      return this.parseUnary();
    }
    return this.parsePower();
  }

  private parsePower(): CompiledExpr | null {
    const base = this.parsePrimary();
    if (!base) return null;
    // Right-associative exponent
    if (this.consumeOp('^')) {
      const exponent = this.parseUnary();
      if (!exponent) return null;
      return (s) => Math.pow(base(s), exponent(s));
    }
    return base;
  }

  private parsePrimary(): CompiledExpr | null {
    const t = this.peek();
    if (!t) return null;

    if (t.kind === 'num') {
      this.pos++;
      const v = t.value;
      return () => v;
    }

    if (t.kind === 'ident') {
      this.pos++;
      const name = t.value;
      // Function call
      if (this.consumeOp('(')) {
        const fn = FUNCTIONS[name];
        if (!fn) return null;
        const args: CompiledExpr[] = [];
        if (!this.consumeOp(')')) {
          for (;;) {
            const arg = this.parseAdditive();
            if (!arg) return null;
            args.push(arg);
            if (this.consumeOp(')')) break;
            if (!this.consumeOp(',')) return null;
          }
        }
        return (s) => fn(...args.map((a) => a(s)));
      }
      // Constant or variable
      if (name in CONSTANTS) {
        const v = CONSTANTS[name];
        return () => v;
      }
      return (s) => {
        const v = s[name];
        return typeof v === 'number' && isFinite(v) ? v : 0;
      };
    }

    if (t.kind === 'op' && t.value === '(') {
      this.pos++;
      const inner = this.parseAdditive();
      if (!inner) return null;
      if (!this.consumeOp(')')) return null;
      return inner;
    }

    return null;
  }
}

/**
 * Compile an expression into a reusable closure. Returns null if the
 * expression can't be parsed (unknown syntax/characters).
 */
export function compileExpr(expr: string): CompiledExpr | null {
  const tokens = tokenize(expr.trim());
  if (!tokens || tokens.length === 0) return null;
  return new Parser(tokens).parse();
}

/**
 * Evaluate an expression against a variable scope.
 * Returns fallback when the expression can't be parsed or yields NaN/Infinity.
 */
export function evaluateExpr(expr: string, scope: Scope = {}, fallback = 0): number {
  const fn = compileExpr(expr);
  if (!fn) return fallback;
  const v = fn(scope);
  return isFinite(v) ? v : fallback;
}

/**
 * Build a variable scope from an OpenSCAD parameter block.
 * Evaluates `name = expr;` lines top-to-bottom so later parameters
 * can reference earlier ones (e.g. `rod_l = crank_r * 4;`).
 */
export function buildScope(parameterBlock: string): Scope {
  const scope: Scope = {};
  for (const rawLine of parameterBlock.split('\n')) {
    // Strip trailing comments
    const line = rawLine.replace(/\/\/.*$/, '').trim();
    const m = line.match(/^([a-zA-Z_$][\w$]*)\s*=\s*([^;]+);/);
    if (!m) continue;
    const fn = compileExpr(m[2]);
    if (!fn) continue;
    const v = fn(scope);
    if (isFinite(v)) scope[m[1]] = v;
  }
  return scope;
}
