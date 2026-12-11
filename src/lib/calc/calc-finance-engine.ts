/**
 * Wave 4 Calculators, Unit Converters, Finance & Business PDF Engine
 * ==================================================================
 * Pure recursive-descent math parser (ZERO eval/Function), BigInt ops,
 * amortization/compound schedules, IBAN mod-97, and @cantoo/pdf-lib invoices.
 */

import { PDFDocument, StandardFonts, rgb } from "@cantoo/pdf-lib";

type Token =
  | { type: "num"; value: number }
  | { type: "id"; value: string }
  | { type: "op"; value: string }
  | { type: "lparen" | "rparen" | "comma" };

function tokenizeMath(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/\d/.test(ch) || (ch === "." && /\d/.test(expr[i + 1] ?? ""))) {
      let numStr = "";
      while (i < expr.length && /[\d.eE+-]/.test(expr[i])) {
        if ((expr[i] === "+" || expr[i] === "-") && !/[eE]/.test(expr[i - 1] ?? "")) break;
        numStr += expr[i++];
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) throw new Error(`Invalid number literal: ${numStr}`);
      tokens.push({ type: "num", value: val });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = "";
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) id += expr[i++];
      tokens.push({ type: "id", value: id.toLowerCase() });
      continue;
    }
    if ("+-*/%^".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i++;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma" });
      i++;
      continue;
    }
    throw new Error(`Unexpected character in expression: "${ch}"`);
  }
  return tokens;
}

const MATH_FUNCS: Record<string, (...args: number[]) => number> = {
  sqrt: (x) => Math.sqrt(x),
  abs: (x) => Math.abs(x),
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  log: (x) => Math.log10(x),
  ln: (x) => Math.log(x),
  exp: (x) => Math.exp(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  round: (x) => Math.round(x),
  pow: (x, y) => Math.pow(x, y),
  min: (...a) => Math.min(...a),
  max: (...a) => Math.max(...a),
};

export function evaluateMathExpression(expr: string): number {
  const tokens = tokenizeMath(expr);
  if (!tokens.length) throw new Error("Expression is empty.");
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpr = (): number => {
    let left = parseTerm();
    while (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { type: "op"; value: string }).value;
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value.match(/^[*/%]$/)) {
      const op = (consume() as { type: "op"; value: string }).value;
      const right = parsePower();
      if (op === "*") left *= right;
      else if (op === "/") {
        if (right === 0) throw new Error("Division by zero.");
        left /= right;
      } else {
        left %= right;
      }
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value === "^") {
      consume();
      return Math.pow(base, parsePower());
    }
    return base;
  };

  const parseUnary = (): number => {
    const t = peek();
    if (t?.type === "op" && (t.value === "-" || t.value === "+")) {
      consume();
      return t.value === "-" ? -parseUnary() : parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    const t = consume();
    if (!t) throw new Error("Unexpected end of expression.");
    if (t.type === "num") return t.value;
    if (t.type === "id") {
      if (t.value === "pi") return Math.PI;
      if (t.value === "e") return Math.E;
      if (peek()?.type === "lparen") {
        consume();
        const args: number[] = [];
        if (peek()?.type !== "rparen") {
          args.push(parseExpr());
          while (peek()?.type === "comma") {
            consume();
            args.push(parseExpr());
          }
        }
        if (consume()?.type !== "rparen") throw new Error(`Expected closing ')' for ${t.value}()`);
        const fn = MATH_FUNCS[t.value];
        if (!fn) throw new Error(`Unknown function: ${t.value}`);
        return fn(...args);
      }
      throw new Error(`Unknown constant or function: ${t.value}`);
    }
    if (t.type === "lparen") {
      const val = parseExpr();
      if (consume()?.type !== "rparen") throw new Error("Missing closing ')'.");
      return val;
    }
    throw new Error("Invalid syntax near operator.");
  };

  const result = parseExpr();
  if (pos !== tokens.length) throw new Error("Trailing tokens in expression.");
  if (!Number.isFinite(result)) throw new Error("Result is infinite or NaN.");
  return result;
}

export function evalBigIntOp(aStr: string, op: "add" | "sub" | "mul" | "div" | "mod" | "pow", bStr: string): string {
  const a = BigInt(aStr.trim());
  const b = BigInt(bStr.trim());
  if (op === "add") return (a + b).toString();
  if (op === "sub") return (a - b).toString();
  if (op === "mul") return (a * b).toString();
  if (op === "div") {
    if (b === BigInt(0)) throw new Error("BigInt division by zero.");
    return (a / b).toString();
  }
  if (op === "mod") {
    if (b === BigInt(0)) throw new Error("BigInt modulo by zero.");
    return (a % b).toString();
  }
  if (b < BigInt(0) || b > BigInt(4096)) throw new Error("BigInt exponent must be between 0 and 4096.");
  return (a ** b).toString();
}

export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const tmp = y;
    y = x % y;
    x = tmp;
  }
  return x;
}

export function lcm(a: number, b: number): number {
  const g = gcd(a, b);
  return g === 0 ? 0 : Math.abs(Math.trunc(a) * Math.trunc(b)) / g;
}

export function simplifyFraction(num: number, den: number): { num: number; den: number } {
  if (den === 0) throw new Error("Denominator cannot be 0.");
  const g = gcd(num, den) || 1;
  const sign = den < 0 ? -1 : 1;
  return { num: (Math.trunc(num) * sign) / g, den: Math.abs(Math.trunc(den)) / g };
}

export function isPrimeNumber(n: number): boolean {
  const v = Math.trunc(n);
  if (v < 2) return false;
  if (v % 2 === 0) return v === 2;
  for (let i = 3; i * i <= v; i += 2) {
    if (v % i === 0) return false;
  }
  return true;
}

export function solveQuadratic(a: number, b: number, c: number): { discriminant: number; roots: string[] } {
  if (a === 0) throw new Error("Coefficient 'a' must be non-zero for a quadratic equation.");
  const d = b * b - 4 * a * c;
  if (d > 0) {
    const r1 = (-b + Math.sqrt(d)) / (2 * a);
    const r2 = (-b - Math.sqrt(d)) / (2 * a);
    return { discriminant: d, roots: [r1.toFixed(6), r2.toFixed(6)] };
  }
  if (d === 0) {
    return { discriminant: 0, roots: [(-b / (2 * a)).toFixed(6)] };
  }
  const real = (-b / (2 * a)).toFixed(4);
  const imag = (Math.sqrt(-d) / (2 * a)).toFixed(4);
  return { discriminant: d, roots: [`${real} + ${imag}i`, `${real} - ${imag}i`] };
}

export function toRomanNumeral(num: number): string {
  const n = Math.trunc(num);
  if (n < 1 || n > 3999) throw new Error("Roman numerals support 1 to 3999.");
  const table: [number, string][] = [
    [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"],
    [100, "C"], [90, "XC"], [50, "L"], [40, "XL"],
    [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
  ];
  let rem = n;
  let out = "";
  for (const [v, sym] of table) {
    while (rem >= v) {
      out += sym;
      rem -= v;
    }
  }
  return out;
}

export type UnitCategory = "length" | "weight" | "volume" | "speed" | "data" | "temperature";

const UNIT_FACTORS_TO_BASE: Record<Exclude<UnitCategory, "temperature">, Record<string, number>> = {
  length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 },
  weight: { kg: 1, g: 0.001, mg: 0.000001, lb: 0.45359237, oz: 0.0283495231 },
  volume: { l: 1, ml: 0.001, gal_us: 3.785411784, qt: 0.946352946, cup: 0.2365882365, fl_oz: 0.0295735296 },
  speed: { mps: 1, kmh: 1 / 3.6, mph: 0.44704, knot: 0.514444 },
  data: { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4 },
};

export function getUnitsForCategory(cat: UnitCategory): string[] {
  if (cat === "temperature") return ["C", "F", "K"];
  return Object.keys(UNIT_FACTORS_TO_BASE[cat]);
}

export function convertUnitValue(value: number, cat: UnitCategory, from: string, to: string): number {
  if (cat === "temperature") {
    let celsius = value;
    if (from === "F") celsius = ((value - 32) * 5) / 9;
    else if (from === "K") celsius = value - 273.15;
    if (to === "C") return celsius;
    if (to === "F") return (celsius * 9) / 5 + 32;
    return celsius + 273.15;
  }
  const map = UNIT_FACTORS_TO_BASE[cat];
  const f = map[from];
  const t = map[to];
  if (!f || !t) throw new Error(`Unsupported unit conversion: ${from} -> ${to}`);
  return (value * f) / t;
}

export function dateDifferenceReport(isoStart: string, isoEnd: string) {
  const d1 = new Date(isoStart);
  const d2 = new Date(isoEnd);
  if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) throw new Error("Invalid start or end date.");
  const startMs = Math.min(d1.getTime(), d2.getTime());
  const endMs = Math.max(d1.getTime(), d2.getTime());
  const totalDays = Math.round((endMs - startMs) / 86_400_000);
  let weekdays = 0;
  const cur = new Date(startMs);
  for (let i = 0; i <= totalDays && i < 20000; i++) {
    const dow = cur.getUTCDay();
    if (dow !== 0 && dow !== 6) weekdays++;
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return { totalDays, weeks: Number((totalDays / 7).toFixed(2)), weekdays };
}

export function calculateLoanAmortization(principal: number, annualRatePct: number, months: number) {
  const n = Math.max(1, Math.min(600, Math.round(months)));
  const r = annualRatePct / 100 / 12;
  const monthlyPayment = r === 0 ? principal / n : (principal * (r * Math.pow(1 + r, n))) / (Math.pow(1 + r, n) - 1);
  let balance = principal;
  let totalInterest = 0;
  const schedule: { month: number; payment: number; principalPaid: number; interestPaid: number; balance: number }[] = [];

  for (let m = 1; m <= n; m++) {
    const interestPaid = balance * r;
    const principalPaid = Math.min(balance, monthlyPayment - interestPaid);
    balance = Math.max(0, balance - principalPaid);
    totalInterest += interestPaid;
    schedule.push({
      month: m,
      payment: Math.round(monthlyPayment * 100) / 100,
      principalPaid: Math.round(principalPaid * 100) / 100,
      interestPaid: Math.round(interestPaid * 100) / 100,
      balance: Math.round(balance * 100) / 100,
    });
  }

  return {
    monthlyPayment: Math.round(monthlyPayment * 100) / 100,
    totalPayment: Math.round((principal + totalInterest) * 100) / 100,
    totalInterest: Math.round(totalInterest * 100) / 100,
    schedule,
  };
}

export function calculateCompoundInterest(
  principal: number,
  monthlyContribution: number,
  annualRatePct: number,
  years: number,
) {
  const yMax = Math.max(1, Math.min(60, Math.round(years)));
  const r = annualRatePct / 100 / 12;
  let balance = principal;
  let contributed = principal;
  const series: { year: number; contributed: number; total: number; interest: number }[] = [];

  for (let y = 1; y <= yMax; y++) {
    for (let m = 0; m < 12; m++) {
      balance = balance * (1 + r) + monthlyContribution;
      contributed += monthlyContribution;
    }
    series.push({
      year: y,
      contributed: Math.round(contributed * 100) / 100,
      total: Math.round(balance * 100) / 100,
      interest: Math.round((balance - contributed) * 100) / 100,
    });
  }

  return {
    futureValue: Math.round(balance * 100) / 100,
    totalContributions: Math.round(contributed * 100) / 100,
    totalInterest: Math.round((balance - contributed) * 100) / 100,
    series,
  };
}

export function validateIbanMod97(rawIban: string): boolean {
  const clean = rawIban.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(clean)) return false;
  const rearranged = clean.slice(4) + clean.slice(0, 4);
  let mod = 0;
  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    const digits = code >= 65 && code <= 90 ? String(code - 55) : ch;
    for (const d of digits) {
      mod = (mod * 10 + Number(d)) % 97;
    }
  }
  return mod === 1;
}

export interface InvoiceLineItem {
  description: string;
  qty: number;
  unitPrice: number;
}

export async function buildInvoicePdfBytes(opts: {
  title: string;
  invoiceNo: string;
  fromName: string;
  toName: string;
  currency: string;
  taxPct: number;
  items: InvoiceLineItem[];
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let y = 785;
  page.drawText(opts.title.toUpperCase(), { x: 48, y, size: 22, font: bold, color: rgb(0.18, 0.14, 0.45) });
  page.drawText(`#${opts.invoiceNo}`, { x: 440, y, size: 12, font: bold, color: rgb(0.35, 0.35, 0.4) });
  y -= 32;
  page.drawText(`From: ${opts.fromName}`, { x: 48, y, size: 11, font, color: rgb(0.1, 0.1, 0.12) });
  page.drawText(`Bill To: ${opts.toName}`, { x: 320, y, size: 11, font, color: rgb(0.1, 0.1, 0.12) });
  y -= 28;

  page.drawLine({ start: { x: 48, y }, end: { x: 547, y }, thickness: 1, color: rgb(0.82, 0.82, 0.86) });
  y -= 18;
  page.drawText("Description", { x: 48, y, size: 10, font: bold });
  page.drawText("Qty", { x: 340, y, size: 10, font: bold });
  page.drawText("Rate", { x: 400, y, size: 10, font: bold });
  page.drawText("Total", { x: 480, y, size: 10, font: bold });
  y -= 14;

  let subtotal = 0;
  for (const item of opts.items.slice(0, 20)) {
    const lineTotal = item.qty * item.unitPrice;
    subtotal += lineTotal;
    page.drawText(item.description.slice(0, 48), { x: 48, y, size: 10, font });
    page.drawText(String(item.qty), { x: 340, y, size: 10, font });
    page.drawText(`${opts.currency}${item.unitPrice.toFixed(2)}`, { x: 400, y, size: 10, font });
    page.drawText(`${opts.currency}${lineTotal.toFixed(2)}`, { x: 480, y, size: 10, font });
    y -= 18;
  }

  y -= 12;
  page.drawLine({ start: { x: 320, y }, end: { x: 547, y }, thickness: 1, color: rgb(0.82, 0.82, 0.86) });
  y -= 18;
  const taxAmt = subtotal * (opts.taxPct / 100);
  const grandTotal = subtotal + taxAmt;
  page.drawText(`Subtotal: ${opts.currency}${subtotal.toFixed(2)}`, { x: 380, y, size: 10, font });
  y -= 16;
  page.drawText(`Tax (${opts.taxPct}%): ${opts.currency}${taxAmt.toFixed(2)}`, { x: 380, y, size: 10, font });
  y -= 20;
  page.drawText(`Total: ${opts.currency}${grandTotal.toFixed(2)}`, {
    x: 380,
    y,
    size: 13,
    font: bold,
    color: rgb(0.18, 0.14, 0.45),
  });

  return await doc.save();
}
