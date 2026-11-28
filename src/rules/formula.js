// Safe recursive-descent arithmetic & comparison evaluator (no eval or Function).
// Supports numbers, + - * / %, parentheses, unary minus, comparisons (< <= > >= == !=),
// functions (floor, ceil, round, min, max, abs, sqrt, if), and braced variables ({LEVEL}, {xp}, etc.).

const KEY_RX = /^[A-Za-z_][A-Za-z0-9_]*$/;

function tokenize(expr) {
  const s = String(expr ?? '').trim();
  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }

    // Braced variable: {LEVEL}, {xp}, {A_ST}
    if (ch === '{') {
      const end = s.indexOf('}', i + 1);
      if (end < 0) throw new Error('Unclosed {variable}');
      const name = s.slice(i + 1, end).trim();
      if (!KEY_RX.test(name)) throw new Error(`Invalid variable name "{${name}}"`);
      tokens.push({ type: 'var', name });
      i = end + 1;
      continue;
    }

    // Number literal
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(s[i + 1] || ''))) {
      const m = /^[0-9]+(?:\.[0-9]+)?|^\.[0-9]+/.exec(s.slice(i));
      if (!m) throw new Error(`Invalid number at "${s.slice(i, i + 8)}"`);
      tokens.push({ type: 'num', value: Number(m[0]) });
      i += m[0].length;
      continue;
    }

    // Two-char comparison operators
    const two = s.slice(i, i + 2);
    if (['<=', '>=', '==', '!='].includes(two)) {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }

    // Single-char operators & delimiters
    if ('+-*/%<>(),'.includes(ch)) {
      tokens.push({ type: ch === '(' || ch === ')' || ch === ',' ? ch : 'op', value: ch });
      i++;
      continue;
    }

    // Identifier (function name or logical keyword)
    if (/[A-Za-z_]/.test(ch)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
      const word = m[0];
      const low = word.toLowerCase();
      if (low === 'and' || low === 'or') {
        tokens.push({ type: 'op', value: low });
      } else {
        tokens.push({ type: 'ident', name: low });
      }
      i += word.length;
      continue;
    }

    throw new Error(`Unexpected character "${ch}"`);
  }
  return tokens;
}

const FUNCS = {
  floor: (a) => Math.floor(a),
  ceil: (a) => Math.ceil(a),
  round: (a) => Math.round(a),
  abs: (a) => Math.abs(a),
  sqrt: (a) => (a < 0 ? 0 : Math.sqrt(a)),
  min: (...args) => (args.length ? Math.min(...args) : 0),
  max: (...args) => (args.length ? Math.max(...args) : 0),
  if: (cond, t, f = 0) => (cond ? t : f),
};

function parseAndEval(tokens, vars) {
  let pos = 0;
  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++];

  function parseOr() {
    let left = parseAnd();
    while (peek()?.type === 'op' && peek().value === 'or') {
      consume();
      const right = parseAnd();
      left = (left && right) || left || right ? 1 : 0;
    }
    return left;
  }

  function parseAnd() {
    let left = parseCmp();
    while (peek()?.type === 'op' && peek().value === 'and') {
      consume();
      const right = parseCmp();
      left = left && right ? 1 : 0;
    }
    return left;
  }

  function parseCmp() {
    let left = parseAdd();
    while (peek()?.type === 'op' && ['<', '<=', '>', '>=', '==', '!='].includes(peek().value)) {
      const op = consume().value;
      const right = parseAdd();
      if (op === '<') left = left < right ? 1 : 0;
      else if (op === '<=') left = left <= right ? 1 : 0;
      else if (op === '>') left = left > right ? 1 : 0;
      else if (op === '>=') left = left >= right ? 1 : 0;
      else if (op === '==') left = left === right ? 1 : 0;
      else if (op === '!=') left = left !== right ? 1 : 0;
    }
    return left;
  }

  function parseAdd() {
    let left = parseMul();
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseMul();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMul() {
    let left = parseUnary();
    while (peek()?.type === 'op' && ['*', '/', '%'].includes(peek().value)) {
      const op = consume().value;
      const right = parseUnary();
      if (op === '*') left = left * right;
      else if (op === '/') {
        if (right === 0) throw new Error('Division by zero');
        left = left / right;
      } else if (op === '%') {
        if (right === 0) throw new Error('Modulo by zero');
        left = left % right;
      }
    }
    return left;
  }

  function parseUnary() {
    if (peek()?.type === 'op' && (peek().value === '-' || peek().value === '+')) {
      const op = consume().value;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw new Error('Unexpected end of formula');

    if (t.type === 'num') {
      consume();
      return t.value;
    }

    if (t.type === 'var') {
      consume();
      if (!vars || !Object.prototype.hasOwnProperty.call(vars, t.name)) {
        throw new Error(`Unknown variable "{${t.name}}"`);
      }
      const v = Number(vars[t.name]);
      if (!Number.isFinite(v)) throw new Error(`Non-numeric variable "{${t.name}}"`);
      return v;
    }

    if (t.type === '(') {
      consume();
      const val = parseOr();
      if (peek()?.type !== ')') throw new Error('Missing closing parenthesis ")"');
      consume();
      return val;
    }

    if (t.type === 'ident') {
      consume();
      const fn = FUNCS[t.name];
      if (!fn) throw new Error(`Unknown function "${t.name}"`);
      if (peek()?.type !== '(') throw new Error(`Expected "(" after function "${t.name}"`);
      consume();
      const args = [];
      if (peek()?.type !== ')') {
        args.push(parseOr());
        while (peek()?.type === ',') {
          consume();
          args.push(parseOr());
        }
      }
      if (peek()?.type !== ')') throw new Error(`Missing ")" for function "${t.name}"`);
      consume();
      return fn(...args);
    }

    throw new Error(`Unexpected token "${t.value || t.name || t.type}"`);
  }

  const result = parseOr();
  if (pos < tokens.length) {
    throw new Error(`Unexpected trailing token "${tokens[pos].value || tokens[pos].name}"`);
  }
  if (!Number.isFinite(result)) throw new Error('Formula result is not finite');
  return result;
}

/**
 * Evaluate a formula string against `vars`.
 * Returns `fallback` when the formula is empty or fails at runtime.
 */
export function evalFormula(expr, vars = {}, fallback = 0) {
  if (typeof expr === 'number') return Number.isFinite(expr) ? expr : fallback;
  const s = String(expr ?? '').trim();
  if (!s) return fallback;
  try {
    const tokens = tokenize(s);
    if (!tokens.length) return fallback;
    return parseAndEval(tokens, vars);
  } catch {
    return fallback;
  }
}

/**
 * Validate formula syntax (with dummy variables = 1). Returns null when valid, or an error string.
 */
export function formulaError(expr) {
  if (typeof expr === 'number') return Number.isFinite(expr) ? null : 'Not a finite number';
  const s = String(expr ?? '').trim();
  if (!s) return null;
  try {
    const tokens = tokenize(s);
    const dummyVars = {};
    for (const t of tokens) {
      if (t.type === 'var') dummyVars[t.name] = 1;
    }
    parseAndEval(tokens, dummyVars);
    return null;
  } catch (e) {
    return e.message || 'Invalid formula';
  }
}
