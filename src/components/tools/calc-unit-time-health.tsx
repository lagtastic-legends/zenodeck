"use client";

import { useEffect, useState } from "react";
import { ArrowLeftRight, Globe, Calendar, Timer, Activity, Dices } from "lucide-react";
import { StudioFrame } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { ParamPanel, ParamSelect, ParamSlider } from "@/components/audio/param-controls";
import { useStudioMode, reportStudioTelemetry } from "@/hooks/useStudioMode";
import {
  convertUnitValue,
  dateDifferenceReport,
  getUnitsForCategory,
  type UnitCategory,
} from "@/lib/calc/calc-finance-engine";

type UnitMode = "units" | "clock" | "dates" | "timers" | "everyday" | "random";
const VALID_MODES: readonly UnitMode[] = ["units", "clock", "dates", "timers", "everyday", "random"];

const MODE_OPTIONS: StudioModeOption<UnitMode>[] = [
  { id: "units", label: "All Unit Converters", icon: ArrowLeftRight, description: "Length, mass, volume, speed, digital storage & temperature converter." },
  { id: "clock", label: "World Clock & Epoch", icon: Globe, description: "Live IANA timezone comparison & Unix epoch timestamp converter." },
  { id: "dates", label: "Date Diff & Workdays", icon: Calendar, description: "Days, weeks & weekday business-day delta between dates." },
  { id: "timers", label: "Pomodoro & Stopwatch", icon: Timer, description: "On-device focus Pomodoro / countdown interval timer." },
  { id: "everyday", label: "BMI, Fuel & Pace", icon: Activity, description: "Health BMI index, running pace, fuel cost & GPA estimator." },
  { id: "random", label: "CSPRNG Randomizer", icon: Dices, description: "Cryptographic random integer range, weighted list picker & dice roller." },
];

export function CalcUnitTimeHealth() {
  const [mode, setMode] = useStudioMode<UnitMode>(VALID_MODES, "units");
  const [cat, setCat] = useState<UnitCategory>("length");
  const [val, setVal] = useState("100");
  const units = getUnitsForCategory(cat);
  const [fromUnit, setFromUnit] = useState(units[0]);
  const [toUnit, setToUnit] = useState(units[1] ?? units[0]);

  const [unixSec, setUnixSec] = useState(() => Math.floor(Date.now() / 1000));
  const [startDate, setStartDate] = useState("2026-01-01");
  const [endDate, setEndDate] = useState("2026-12-31");

  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  const [weightKg, setWeightKg] = useState(70);
  const [heightCm, setHeightCm] = useState(175);
  const [randPool, setRandPool] = useState("Alice\nBob\nCharlie\nDiana\nEvan");
  const [randResult, setRandResult] = useState("");

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const handleCategoryChange = (next: UnitCategory) => {
    setCat(next);
    const list = getUnitsForCategory(next);
    setFromUnit(list[0]);
    setToUnit(list[1] ?? list[0]);
  };

  let converted = "—";
  try {
    const num = Number(val);
    if (Number.isFinite(num)) {
      converted = convertUnitValue(num, cat, fromUnit, toUnit).toFixed(6).replace(/\.?0+$/, "");
    }
  } catch {
    converted = "—";
  }

  let dateRep: { totalDays: number; weeks: number; weekdays: number } | null = null;
  try {
    dateRep = dateDifferenceReport(startDate, endDate);
  } catch {
    dateRep = null;
  }

  const bmi = weightKg / Math.pow(heightCm / 100, 2);

  const rollRandom = () => {
    const lines = randPool.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const arr = new Uint32Array(2);
    globalThis.crypto.getRandomValues(arr);
    const dice = (arr[0] % 6) + 1;
    const picked = lines.length ? lines[arr[1] % lines.length] : "—";
    setRandResult(`Winner: ${picked}  ·  d6 Roll: ${dice}  ·  Random Byte Seed: ${arr[0]}`);
    reportStudioTelemetry({ toolId: "calc-unit-time-health", mode: "random", status: "done" }, `Selected ${picked} (d6=${dice})`);
  };

  return (
    <StudioFrame
      archetype="calc-builder"
      modes={MODE_OPTIONS}
      activeMode={mode}
      onChangeMode={setMode}
      engineLabel="Intl TimeZone + CSPRNG WebCrypto Engine"
    >
      {mode === "units" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <ParamPanel title="Unit Selector">
              <ParamSelect
                label="Category"
                value={cat}
                onChange={(v) => handleCategoryChange(v as UnitCategory)}
                options={[
                  { value: "length", label: "Length" },
                  { value: "weight", label: "Weight / Mass" },
                  { value: "volume", label: "Volume / Cooking" },
                  { value: "speed", label: "Speed" },
                  { value: "data", label: "Data Storage (IEC)" },
                  { value: "temperature", label: "Temperature" },
                ]}
              />
              <div className="grid grid-cols-2 gap-2">
                <ParamSelect label="From" value={fromUnit} onChange={setFromUnit} options={units.map((u) => ({ value: u, label: u }))} />
                <ParamSelect label="To" value={toUnit} onChange={setToUnit} options={units.map((u) => ({ value: u, label: u }))} />
              </div>
            </ParamPanel>
          </div>
          <div className="lg:col-span-7 space-y-3 rounded-2xl border border-white/10 bg-black/40 p-5">
            <label className="text-xs text-slate-400">
              Value ({fromUnit})
              <input
                type="number"
                value={val}
                onChange={(e) => setVal(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-white/10 bg-black/60 px-3 font-mono text-base text-white sm:text-sm"
              />
            </label>
            <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-4 font-mono text-lg font-bold text-violet-200">
              = {converted} {toUnit}
            </div>
          </div>
        </div>
      )}

      {mode === "clock" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs text-slate-400">
              Unix Seconds:
              <input
                type="number"
                value={unixSec}
                onChange={(e) => setUnixSec(Number(e.target.value) || 0)}
                className="ml-2 min-h-[44px] w-44 rounded-xl border border-white/10 bg-black/50 px-3 font-mono text-base text-white sm:text-xs"
              />
            </label>
            <button
              type="button"
              onClick={() => setUnixSec(Math.floor(Date.now() / 1000))}
              className="min-h-[44px] rounded-xl bg-violet-600 px-4 text-xs font-semibold text-white"
            >
              Reset to Now
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {["UTC", "America/New_York", "America/Los_Angeles", "Asia/Kathmandu"].map((tz) => (
              <div key={tz} className="rounded-xl border border-white/10 bg-black/40 p-3.5 font-mono text-xs">
                <div className="text-slate-500">{tz}</div>
                <div className="mt-1 text-sm font-semibold text-slate-100">
                  {new Intl.DateTimeFormat("en-US", {
                    timeZone: tz,
                    dateStyle: "medium",
                    timeStyle: "medium",
                  }).format(new Date(unixSec * 1000))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {mode === "dates" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-3 rounded-2xl border border-white/10 bg-black/40 p-4">
            <label className="block text-xs text-slate-400">
              Start Date
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-xl border border-white/10 bg-black/60 px-3 text-base text-white sm:text-xs" />
            </label>
            <label className="block text-xs text-slate-400">
              End Date
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-xl border border-white/10 bg-black/60 px-3 text-base text-white sm:text-xs" />
            </label>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/40 p-5 font-mono text-xs space-y-2 text-slate-200">
            <div>Total Calendar Days : <span className="text-emerald-300 font-bold">{dateRep?.totalDays ?? "—"}</span></div>
            <div>Calendar Weeks      : {dateRep?.weeks ?? "—"}</div>
            <div>Business Weekdays   : <span className="text-violet-300 font-bold">{dateRep?.weekdays ?? "—"}</span></div>
          </div>
        </div>
      )}

      {mode === "timers" && (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-white/10 bg-black/40 p-8">
          <div className="font-mono text-5xl font-bold text-white">
            {String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:{String(secondsLeft % 60).padStart(2, "0")}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              className="min-h-[44px] rounded-xl bg-violet-600 px-5 text-xs font-semibold text-white"
            >
              {timerRunning ? "Pause" : "Start Focus"}
            </button>
            <button
              type="button"
              onClick={() => {
                setTimerRunning(false);
                setSecondsLeft(25 * 60);
              }}
              className="min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] px-4 text-xs text-slate-200"
            >
              Reset 25:00
            </button>
          </div>
        </div>
      )}

      {mode === "everyday" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ParamPanel title="Health & Pace Inputs">
            <ParamSlider label="Weight" value={weightKg} min={35} max={180} display={(v) => `${v} kg`} onChange={setWeightKg} />
            <ParamSlider label="Height" value={heightCm} min={120} max={220} display={(v) => `${v} cm`} onChange={setHeightCm} />
          </ParamPanel>
          <div className="rounded-2xl border border-white/10 bg-black/40 p-5 font-mono text-xs space-y-2 text-slate-200">
            <div>BMI Score        : <span className="text-emerald-300 font-bold">{bmi.toFixed(1)}</span></div>
            <div>Category         : {bmi < 18.5 ? "Underweight" : bmi < 25 ? "Healthy" : bmi < 30 ? "Overweight" : "Obese"}</div>
            <div>Est. BMR (Kcal)  : {Math.round(10 * weightKg + 6.25 * heightCm - 5 * 28)} kcal/day</div>
          </div>
        </div>
      )}

      {mode === "random" && (
        <div className="space-y-3">
          <textarea
            value={randPool}
            onChange={(e) => setRandPool(e.target.value)}
            rows={5}
            className="w-full rounded-xl border border-white/10 bg-black/50 p-3 font-mono text-base text-slate-100 sm:text-xs"
          />
          <button
            type="button"
            onClick={rollRandom}
            className="min-h-[44px] rounded-xl bg-violet-600 px-5 text-xs font-semibold text-white"
          >
            Pick Random Item & Roll d6
          </button>
          {randResult && <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-3 font-mono text-xs text-emerald-300">{randResult}</div>}
        </div>
      )}
    </StudioFrame>
  );
}
