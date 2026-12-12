import { ImageResponse } from "next/og";

export const dynamic = "force-static";
export const alt = "ZenoDeck — 845+ Free Offline Privacy Tools Across 60 Studios";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          background: "linear-gradient(135deg, #090714 0%, #140f2d 55%, #071923 100%)",
          color: "#f8fafc",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "14px",
            fontSize: "20px",
            fontWeight: 700,
            letterSpacing: "0.2em",
            color: "#c4b5fd",
          }}
        >
          <span>ZENODECK · 100% ON-DEVICE</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div
            style={{
              fontSize: "66px",
              fontWeight: 900,
              lineHeight: 1.05,
              letterSpacing: "-0.02em",
              color: "#ffffff",
            }}
          >
            845+ Free Offline Tools Across 60 Studios.
          </div>
          <div
            style={{
              fontSize: "28px",
              lineHeight: 1.4,
              color: "#cbd5e1",
            }}
          >
            PDF · Video & Audio · Images · Developer · Spreadsheets · Crypto · Design · Text · Finance · SEO
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid rgba(255,255,255,0.16)",
            paddingTop: "24px",
            fontSize: "22px",
            color: "#38bdf8",
            fontWeight: 700,
          }}
        >
          <span>WebAssembly · Pure TypeScript · Zero Server Uploads</span>
          <span>omni-tool-two.vercel.app</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
