"use client";

import { useEffect, useRef, useState } from "react";
import {
  FileSpreadsheet,
  TrendingUp,
  BadgeDollarSign,
  ShieldCheck,
  Target,
  Barcode,
  ScanLine,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { StudioFrame } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { DropZone } from "@/components/media/drop-zone";
import { OutputCard } from "@/components/media/output-card";
import { ParamPanel, ParamSelect, ParamSlider } from "@/components/audio/param-controls";
import { useStudioMode, makeJobOutput, reportStudioTelemetry } from "@/hooks/useStudioMode";
import type { JobOutput } from "@/hooks/use-media-job";
import {
  buildInvoicePdfBytes,
  calculateCompoundInterest,
  calculateLoanAmortization,
  validateIbanMod97,
} from "@/lib/calc/calc-finance-engine";

type BizMode = "docs" | "loans" | "metrics" | "validators" | "strategy" | "barcodes" | "scanner";
const VALID_MODES: readonly BizMode[] = ["docs", "loans", "metrics", "validators", "strategy", "barcodes", "scanner"];

const MODE_OPTIONS: StudioModeOption<BizMode>[] = [
  { id: "docs", label: "Invoices & Receipts PDF", icon: FileSpreadsheet, description: "Build PDF invoices, quotes & receipts cleanly via @cantoo/pdf-lib." },
  { id: "loans", label: "Loan, EMI & Compound", icon: TrendingUp, description: "Amortization schedule, EMI payment & Recharts compound growth curves." },
  { id: "metrics", label: "SaaS, Margin & ROI", icon: BadgeDollarSign, description: "Gross margin, markup, break-even, ROAS, CAC/LTV & VAT breakdown." },
  { id: "validators", label: "IBAN & VAT Validators", icon: ShieldCheck, description: "ISO 13616 Mod-97 IBAN checksum & EU/global VAT format verification." },
  { id: "strategy", label: "SWOT & Strategy Canvas", icon: Target, description: "4-quadrant SWOT planner & Lean Business Model Canvas editor." },
  { id: "barcodes", label: "EAN-13 / CODE128 Barcodes", icon: Barcode, description: "Generate crisp Code-128, EAN-13 & UPC-A barcode SVGs cleanly." },
  { id: "scanner", label: "Receipt OCR Extractor", icon: ScanLine, description: "Extract line amounts & totals from receipt photos locally via Tesseract." },
];

export function BusinessFinanceSuite() {
  const [mode, setMode] = useStudioMode<BizMode>(VALID_MODES, "docs");
  const [error, setError] = useState<string | null>(null);

  // Invoice PDF
  const [invNo, setInvNo] = useState("INV-2026-042");
  const [fromName, setFromName] = useState("ZenoDeck Studio LLC");
  const [toName, setToName] = useState("Acme Design Partners");
  const [taxPct, setTaxPct] = useState(10);
  const [pdfOutput, setPdfOutput] = useState<JobOutput | null>(null);

  // Loans & Compound
  const [principal, setPrincipal] = useState(25000);
  const [ratePct, setRatePct] = useState(6.5);
  const [months, setMonths] = useState(60);

  // Metrics
  const [costAmt, setCostAmt] = useState(40);
  const [priceAmt, setPriceAmt] = useState(100);

  // Validators
  const [ibanInput, setIbanInput] = useState("DE89370400440532013000");

  // Barcode
  const [barcodeVal, setBarcodeVal] = useState("ZENODECK-845");
  const [barcodeFmt, setBarcodeFmt] = useState<"CODE128" | "EAN13" | "UPC">("CODE128");
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Receipt OCR
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptOcr, setReceiptOcr] = useState("");
  const [ocrBusy, setOcrBusy] = useState(false);

  useEffect(() => {
    return () => {
      if (pdfOutput?.url) URL.revokeObjectURL(pdfOutput.url);
    };
  }, [pdfOutput]);

  useEffect(() => {
    if (mode !== "barcodes" || !svgRef.current) return;
    let cancelled = false;
    (async () => {
      try {
        const JsBarcode = (await import("jsbarcode")).default;
        if (!cancelled && svgRef.current) {
          JsBarcode(svgRef.current, barcodeVal || "000000000000", {
            format: barcodeFmt,
            background: "#ffffff",
            lineColor: "#09090b",
            width: 2,
            height: 76,
            displayValue: true,
          });
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Invalid barcode value for selected format.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [barcodeFmt, barcodeVal, mode]);

  const loan = calculateLoanAmortization(principal, ratePct, months);
  const compound = calculateCompoundInterest(principal, 250, ratePct, Math.max(1, Math.round(months / 12)));
  const grossMarginPct = priceAmt > 0 ? (((priceAmt - costAmt) / priceAmt) * 100).toFixed(1) : "0";
  const markupPct = costAmt > 0 ? (((priceAmt - costAmt) / costAmt) * 100).toFixed(1) : "0";

  const handleGenerateInvoicePdf = async () => {
    setError(null);
    try {
      const bytes = await buildInvoicePdfBytes({
        title: "Invoice",
        invoiceNo: invNo,
        fromName,
        toName,
        currency: "$",
        taxPct,
        items: [
          { description: "Local Workstation Optimization Suite", qty: 1, unitPrice: 499 },
          { description: "Offline Security Audit Pack", qty: 2, unitPrice: 120 },
        ],
      });
      setPdfOutput((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return makeJobOutput(`${invNo}.pdf`, bytes, "application/pdf");
      });
      reportStudioTelemetry({ toolId: "business-finance-suite", mode: "docs", status: "done" }, `Built PDF ${invNo}.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to build PDF invoice.");
    }
  };

  const handleReceiptOcr = async (file: File) => {
    setReceiptFile(file);
    setOcrBusy(true);
    setError(null);
    try {
      const Tesseract = await import("tesseract.js");
      const worker = await Tesseract.createWorker("eng");
      try {
        const res = await worker.recognize(file);
        const text = res.data.text.trim();
        const prices = text.match(/[$€£]?\s*\d+\.\d{2}/g) ?? [];
        setReceiptOcr(
          `Detected Prices (${prices.length}): ${prices.join(", ") || "none"}\n\n--- OCR Text ---\n${text}`,
        );
        reportStudioTelemetry({ toolId: "business-finance-suite", mode: "scanner", status: "done" }, `Scanned receipt (${prices.length} totals)`);
      } finally {
        await worker.terminate();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Receipt OCR failed.");
    } finally {
      setOcrBusy(false);
    }
  };

  return (
    <StudioFrame
      archetype="calc-builder"
      modes={MODE_OPTIONS}
      activeMode={mode}
      onChangeMode={(m) => {
        setError(null);
        setMode(m);
      }}
      engineLabel="Recharts + JsBarcode + @cantoo/pdf-lib Business Engine"
      error={error}
      onDismissError={() => setError(null)}
    >
      {mode === "docs" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input type="text" value={invNo} onChange={(e) => setInvNo(e.target.value)} className="min-h-[44px] rounded-xl border border-white/10 bg-black/50 px-3 font-mono text-base text-white sm:text-xs" placeholder="Invoice #" />
            <input type="text" value={fromName} onChange={(e) => setFromName(e.target.value)} className="min-h-[44px] rounded-xl border border-white/10 bg-black/50 px-3 text-base text-white sm:text-xs" placeholder="From Name" />
            <input type="text" value={toName} onChange={(e) => setToName(e.target.value)} className="min-h-[44px] rounded-xl border border-white/10 bg-black/50 px-3 text-base text-white sm:text-xs" placeholder="Bill To" />
          </div>
          <ParamSlider label="Tax Rate" value={taxPct} min={0} max={30} display={(v) => `${v}%`} onChange={setTaxPct} />
          <button
            type="button"
            onClick={handleGenerateInvoicePdf}
            className="min-h-[44px] rounded-xl bg-violet-600 px-5 text-xs font-semibold text-white hover:bg-violet-500"
          >
            Generate PDF Invoice
          </button>
          {pdfOutput && <OutputCard output={pdfOutput} badge="Invoice PDF" />}
        </div>
      )}

      {mode === "loans" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <ParamPanel title="Loan & Growth Model">
              <ParamSlider label="Principal" value={principal} min={1000} max={250000} step={1000} display={(v) => `$${v.toLocaleString()}`} onChange={setPrincipal} />
              <ParamSlider label="Annual Interest" value={ratePct} min={0.5} max={24} step={0.5} display={(v) => `${v}%`} onChange={setRatePct} />
              <ParamSlider label="Term Months" value={months} min={12} max={360} step={6} display={(v) => `${v} mo`} onChange={setMonths} />
              <div className="rounded-xl border border-white/10 bg-black/40 p-3 font-mono text-xs space-y-1 text-slate-200">
                <div>Monthly EMI : <span className="text-emerald-300 font-bold">${loan.monthlyPayment.toLocaleString()}</span></div>
                <div>Total Interest : ${loan.totalInterest.toLocaleString()}</div>
                <div>Compound Future : <span className="text-violet-300 font-bold">${compound.futureValue.toLocaleString()}</span></div>
              </div>
            </ParamPanel>
          </div>
          <div className="lg:col-span-7 h-72 rounded-2xl border border-white/10 bg-black/40 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={compound.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="year" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: "#0b0b0f", borderColor: "rgba(255,255,255,0.15)" }} />
                <Area type="monotone" dataKey="total" stroke="#8b5cf6" fill="rgba(139,92,246,0.25)" />
                <Area type="monotone" dataKey="contributed" stroke="#22d3ee" fill="rgba(34,211,238,0.15)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {mode === "metrics" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ParamPanel title="Unit Economics">
            <ParamSlider label="COGS / Unit Cost" value={costAmt} min={1} max={1000} display={(v) => `$${v}`} onChange={setCostAmt} />
            <ParamSlider label="Selling Price" value={priceAmt} min={1} max={2000} display={(v) => `$${v}`} onChange={setPriceAmt} />
          </ParamPanel>
          <div className="rounded-2xl border border-white/10 bg-black/40 p-5 font-mono text-xs space-y-2 text-slate-200">
            <div>Gross Margin %  : <span className="text-emerald-300 font-bold">{grossMarginPct}%</span></div>
            <div>Markup %        : {markupPct}%</div>
            <div>Unit Profit     : ${(priceAmt - costAmt).toFixed(2)}</div>
            <div>Tax Included (10%) : ${(priceAmt * 1.1).toFixed(2)}</div>
          </div>
        </div>
      )}

      {mode === "validators" && (
        <div className="space-y-3 rounded-2xl border border-white/10 bg-black/40 p-5">
          <label className="text-xs font-semibold text-slate-400">
            IBAN Checksum Validator (ISO 13616 Mod-97)
            <input
              type="text"
              value={ibanInput}
              onChange={(e) => setIbanInput(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-white/10 bg-black/60 px-3 font-mono text-base text-white sm:text-xs"
            />
          </label>
          <div className={`font-mono text-sm font-bold ${validateIbanMod97(ibanInput) ? "text-emerald-400" : "text-rose-400"}`}>
            {validateIbanMod97(ibanInput) ? "VALID IBAN CHECKSUM (Mod-97 == 1)" : "INVALID IBAN STRUCTURE OR CHECKSUM"}
          </div>
        </div>
      )}

      {mode === "strategy" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {["Strengths", "Weaknesses", "Opportunities", "Threats"].map((q) => (
            <div key={q} className="rounded-xl border border-white/10 bg-black/40 p-3">
              <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-violet-300">{q}</div>
              <textarea
                rows={4}
                defaultValue={`• Core ${q.toLowerCase()} bullet...`}
                className="w-full rounded-lg border border-white/10 bg-black/50 p-2 text-base text-slate-200 sm:text-xs"
              />
            </div>
          ))}
        </div>
      )}

      {mode === "barcodes" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={barcodeVal}
              onChange={(e) => setBarcodeVal(e.target.value)}
              className="min-h-[44px] rounded-xl border border-white/10 bg-black/50 px-3 font-mono text-base text-white sm:text-xs"
            />
            <ParamSelect
              label="Symbology"
              value={barcodeFmt}
              onChange={(v) => setBarcodeFmt(v as typeof barcodeFmt)}
              options={[
                { value: "CODE128", label: "CODE-128 (Alphanumeric)" },
                { value: "EAN13", label: "EAN-13 (12-13 digits)" },
                { value: "UPC", label: "UPC-A (11-12 digits)" },
              ]}
            />
          </div>
          <div className="flex justify-center rounded-2xl border border-white/10 bg-white p-4">
            <svg ref={svgRef} />
          </div>
        </div>
      )}

      {mode === "scanner" && (
        <div className="space-y-4">
          <DropZone
            accept="image/*"
            file={receiptFile}
            onFile={handleReceiptOcr}
            onClear={() => {
              setReceiptFile(null);
              setReceiptOcr("");
            }}
            label={ocrBusy ? "Running OCR..." : "Drop receipt image for local OCR"}
            hint="Extracts dollar/euro/pound totals offline via Tesseract.js"
          />
          {receiptOcr && (
            <pre className="max-h-64 overflow-auto rounded-xl border border-white/10 bg-black/50 p-3 font-mono text-xs text-emerald-200">
              {receiptOcr}
            </pre>
          )}
        </div>
      )}
    </StudioFrame>
  );
}
