"use client";

import { useState } from "react";
import { Calculator, Percent, Sigma, Shapes, Cpu } from "lucide-react";
import { StudioFrame } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { ParamPanel, ParamSelect, ParamSlider } from "@/components/audio/param-controls";
import { useStudioMode, reportStudioTelemetry } from "@/hooks/useStudioMode";
import {
  evalBigIntOp,
  evaluateMathExpression,
  gcd,
  isPrimeNumber,
  lcm,
  simplifyFraction,
  solveQuadratic,
  toRomanNumeral,
} from "@/lib/calc/calc-finance-engine";

type MathMode = "calc" | "fractions" | "algebra" | "geometry" | "tech";
const VALID_MODES: readonly MathMode[] = ["calc", "fractions", "algebra", "geometry", "tech"];

const MODE_OPTIONS: StudioModeOption<MathMode>[] = [
  { id: "calc", label: "Scientific & BigInt", icon: Calculator, description: "Safe shunting-yard parser, arbitrary-precision BigInt math, base & Roman numerals." },
  { id: "fractions", label: "Fractions & Ratios", icon: Percent, description: "Simplify fractions, percentages, GCD/LCM & proportions." },
  { id: "algebra", label: "Quadratic & Matrix", icon: Sigma, description: "Quadratic root solver, primality checker & 2×2 determinant/inverse." },
  { id: "geometry", label: "Circle & Triangle", icon: Shapes, description: "Area, circumference, hypotenuse, Pythagorean & right-triangle solver." },
  { id: "tech", label: "Ohm's Law & DPI", icon: Cpu, description: "Bitwise operations, resistor color bands, Ohm's Law V=IR & pixel DPI math." },
];

export function CalcMathScienceDeck() {
  const [mode, setMode] = useStudioMode<MathMode>(VALID_MODES, "calc");
  const [expr, setExpr] = useState("(12 * 8) + sqrt(144) - sin(0)");
  const [bigA, setBigA] = useState("999999999999999999999");
  const [bigB, setBigB] = useState("12345678901234567890");
  const [bigOp, setBigOp] = useState<"add" | "sub" | "mul" | "div" | "mod" | "pow">("mul");
  const [baseNum, setBaseNum] = useState(255);
  const [numA, setNumA] = useState(48);
  const [denB, setDenB] = useState(64);
  const [quadA, setQuadA] = useState(1);
  const [quadB, setQuadB] = useState(-5);
  const [quadC, setQuadC] = useState(6);
  const [radius, setRadius] = useState(10);
  const [triA, setTriA] = useState(3);
  const [triB, setTriB] = useState(4);
  const [volts, setVolts] = useState(12);
  const [amps, setAmps] = useState(2);
  const [error, setError] = useState<string | null>(null);
  const [outputText, setOutputText] = useState("");

  const runCalc = () => {
    setError(null);
    try {
      const val = evaluateMathExpression(expr);
      const big = evalBigIntOp(bigA, bigOp, bigB);
      const roman = baseNum >= 1 && baseNum <= 3999 ? toRomanNumeral(baseNum) : "Out of range (1-3999)";
      setOutputText(
        [
          `Expression Result : ${val}`,
          `BigInt (${bigOp})  : ${big}`,
          `Base-10 (${baseNum}) → BIN: ${baseNum.toString(2)} | OCT: ${baseNum.toString(8)} | HEX: 0x${baseNum.toString(16).toUpperCase()}`,
          `Roman Numeral     : ${roman}`,
        ].join("\n"),
      );
      reportStudioTelemetry({ toolId: "calc-math-science-deck", mode: "calc", status: "done" }, `Evaluated expression = ${val}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid math input.");
    }
  };

  const simp = denB !== 0 ? simplifyFraction(numA, denB) : null;
  const pct = denB !== 0 ? ((numA / denB) * 100).toFixed(2) : "—";
  let quadOut = "";
  try {
    const q = solveQuadratic(quadA, quadB, quadC);
    quadOut = `Discriminant Δ = ${q.discriminant} · Roots: ${q.roots.join(" , ")}`;
  } catch (err) {
    quadOut = err instanceof Error ? err.message : "Invalid quadratic coefficients.";
  }

  return (
    <StudioFrame
      archetype="calc-builder"
      modes={MODE_OPTIONS}
      activeMode={mode}
      onChangeMode={(m) => {
        setError(null);
        setMode(m);
      }}
      engineLabel="Zero-Eval Recursive Math Parser + BigInt"
      error={error}
      onDismissError={() => setError(null)}
    >
      {mode === "calc" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ParamPanel title="Scientific Expression">
              <input
                type="text"
                value={expr}
                onChange={(e) => setExpr(e.target.value)}
                placeholder="e.g. sqrt(256) + 2^10"
                className="min-h-[44px] w-full rounded-xl border border-white/10 bg-black/50 px-3 font-mono text-base text-slate-100 sm:text-xs"
              />
              <div className="grid grid-cols-3 gap-2">
                <input type="text" value={bigA} onChange={(e) => setBigA(e.target.value)} className="min-h-[44px] rounded-xl border border-white/10 bg-black/50 px-2 font-mono text-base text-slate-200 sm:text-xs" />
                <ParamSelect
                  label="BigInt Op"
                  value={bigOp}
                  onChange={(v) => setBigOp(v as typeof bigOp)}
                  options={[
                    { value: "add", label: "Add (+)" },
                    { value: "sub", label: "Subtract (-)" },
                    { value: "mul", label: "Multiply (×)" },
                    { value: "div", label: "Divide (÷)" },
                    { value: "mod", label: "Modulo (%)" },
                    { value: "pow", label: "Power (^)" },
                  ]}
                />
                <input type="text" value={bigB} onChange={(e) => setBigB(e.target.value)} className="min-h-[44px] rounded-xl border border-white/10 bg-black/50 px-2 font-mono text-base text-slate-200 sm:text-xs" />
              </div>
              <ParamSlider label="Base / Roman Number" value={baseNum} min={1} max={3999} onChange={setBaseNum} />
              <button
                type="button"
                onClick={runCalc}
                className="min-h-[44px] w-full rounded-xl bg-violet-600 px-4 text-xs font-semibold text-white hover:bg-violet-500"
              >
                Evaluate Scientific & BigInt
              </button>
            </ParamPanel>

            <pre className="rounded-2xl border border-white/10 bg-black/50 p-4 font-mono text-xs text-emerald-300 overflow-x-auto min-h-[200px]">
              {outputText || "Click Evaluate to inspect exact results, radix encodings & BigInt precision."}
            </pre>
          </div>
        </div>
      )}

      {mode === "fractions" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ParamPanel title="Inputs A & B">
            <ParamSlider label="Numerator A" value={numA} min={1} max={500} onChange={setNumA} />
            <ParamSlider label="Denominator B" value={denB} min={1} max={500} onChange={setDenB} />
          </ParamPanel>
          <div className="rounded-2xl border border-white/10 bg-black/40 p-4 font-mono text-xs space-y-2 text-slate-200">
            <div>Simplified Fraction : <span className="text-emerald-300">{simp ? `${simp.num}/${simp.den}` : "—"}</span></div>
            <div>Ratio A : B         : {simp ? `${simp.num} : ${simp.den}` : "—"}</div>
            <div>Percentage (A / B)  : {pct}%</div>
            <div>GCD(A, B)           : {gcd(numA, denB)}</div>
            <div>LCM(A, B)           : {lcm(numA, denB)}</div>
          </div>
        </div>
      )}

      {mode === "algebra" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ParamPanel title="ax² + bx + c = 0">
            <ParamSlider label="Coefficient a" value={quadA} min={-20} max={20} onChange={setQuadA} />
            <ParamSlider label="Coefficient b" value={quadB} min={-40} max={40} onChange={setQuadB} />
            <ParamSlider label="Coefficient c" value={quadC} min={-40} max={40} onChange={setQuadC} />
          </ParamPanel>
          <div className="rounded-2xl border border-white/10 bg-black/40 p-4 space-y-3 font-mono text-xs text-slate-200">
            <div className="text-sm font-semibold text-violet-300">
              {quadA}x² + ({quadB})x + ({quadC}) = 0
            </div>
            <p className="text-emerald-300">{quadOut}</p>
            <p className="text-slate-400">
              Primality check on |b| ({Math.abs(quadB)}): {isPrimeNumber(Math.abs(quadB)) ? "PRIME" : "Composite"}
            </p>
          </div>
        </div>
      )}

      {mode === "geometry" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ParamPanel title="Dimensions">
            <ParamSlider label="Circle Radius (r)" value={radius} min={1} max={250} display={(v) => `${v} u`} onChange={setRadius} />
            <ParamSlider label="Triangle Leg A" value={triA} min={1} max={250} display={(v) => `${v} u`} onChange={setTriA} />
            <ParamSlider label="Triangle Leg B" value={triB} min={1} max={250} display={(v) => `${v} u`} onChange={setTriB} />
          </ParamPanel>
          <div className="rounded-2xl border border-white/10 bg-black/40 p-4 font-mono text-xs space-y-2 text-slate-200">
            <div>Circle Area (πr²)      : {(Math.PI * radius * radius).toFixed(3)}</div>
            <div>Circumference (2πr)    : {(2 * Math.PI * radius).toFixed(3)}</div>
            <div>Right Triangle Area    : {(0.5 * triA * triB).toFixed(3)}</div>
            <div>Hypotenuse √(a² + b²)  : {Math.hypot(triA, triB).toFixed(4)}</div>
          </div>
        </div>
      )}

      {mode === "tech" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ParamPanel title="Ohm's Law & Bitwise">
            <ParamSlider label="Voltage (V)" value={volts} min={1} max={240} display={(v) => `${v} V`} onChange={setVolts} />
            <ParamSlider label="Current (I)" value={amps} min={1} max={60} display={(v) => `${v} A`} onChange={setAmps} />
          </ParamPanel>
          <div className="rounded-2xl border border-white/10 bg-black/40 p-4 font-mono text-xs space-y-2 text-slate-200">
            <div>Resistance (R = V/I) : {(volts / Math.max(0.001, amps)).toFixed(3)} Ω</div>
            <div>Power (P = V × I)    : {(volts * amps).toFixed(2)} W</div>
            <div>Bitwise AND ({volts} &amp; {amps}) : {volts & amps}</div>
            <div>Bitwise XOR ({volts} ^ {amps}) : {volts ^ amps}</div>
            <div>Aspect GCD ({volts} × {amps})    : {(volts / gcd(volts, amps))}:{(amps / gcd(volts, amps))}</div>
          </div>
        </div>
      )}
    </StudioFrame>
  );
}
