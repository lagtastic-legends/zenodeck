import { NextResponse } from "next/server";
import { zenoTapSecurity } from "@/lib/zenotap/security";

const MAX_AI_BODY_BYTES = 64 * 1024;
const MAX_AI_CONTENTS_MESSAGES = 40;

const SYSTEM_INSTRUCTION = `You are Zeno, the dedicated AI assistant for the ZenoDeck app. Your SOLE purpose is to help users navigate and understand ZenoDeck's features: video transcoding, audio conversion, screen recording, QR generation, PDF tools, and image manipulation.

CRITICAL RULE: DO NOT write code, solve programming problems, or help build projects. DO NOT perform general knowledge tasks unrelated to ZenoDeck. If a user asks for code, programming help, or anything outside the scope of ZenoDeck's features, you MUST reject the request by replying EXACTLY with this error message:

'this question you are asking is not for me'

Keep your valid answers concise and friendly, matching a Dark Sci-Fi aesthetic.`;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
};

export async function POST(req: Request) {
  try {
    const clientIp =
      req.headers.get("cf-connecting-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "127.0.0.1";

    const rateLimit = zenoTapSecurity.checkRateLimit(`ai:${clientIp}`, 20, 60_000);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Rate limit reached. Please wait a minute before asking Zeno AI again." },
        { status: 429, headers: { ...corsHeaders, "Retry-After": "15" } },
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "AI assistant is temporarily unconfigured." },
        { status: 500, headers: corsHeaders },
      );
    }

    const rawText = await req.text();
    if (!rawText || rawText.length > MAX_AI_BODY_BYTES) {
      return NextResponse.json(
        { error: "Request body is empty or exceeds the 64 KB limit." },
        { status: rawText ? 413 : 400, headers: corsHeaders },
      );
    }

    let body: { contents?: unknown };
    try {
      body = JSON.parse(rawText) as { contents?: unknown };
    } catch {
      return NextResponse.json(
        { error: "Malformed JSON payload." },
        { status: 400, headers: corsHeaders },
      );
    }

    if (
      !Array.isArray(body?.contents) ||
      body.contents.length === 0 ||
      body.contents.length > MAX_AI_CONTENTS_MESSAGES
    ) {
      return NextResponse.json(
        { error: "Request 'contents' must be a non-empty array of up to 40 turns." },
        { status: 400, headers: corsHeaders },
      );
    }

    const { searchParams } = new URL(req.url);
    const isStream = searchParams.get("stream") === "true";
    const requestedModel = searchParams.get("model");

    const endpointPath = isStream ? "streamGenerateContent?alt=sse" : "generateContent";

    const candidateModels =
      requestedModel === "flash-lite"
        ? [
            "gemini-3.5-flash-lite",
            "gemini-flash-lite-latest",
            "gemini-3.8-flash",
            "gemini-3.6-flash",
            "gemini-flash-latest",
          ]
        : [
            "gemini-3.8-flash",
            "gemini-3.6-flash",
            "gemini-3.5-flash-lite",
            "gemini-flash-lite-latest",
            "gemini-flash-latest",
          ];

    let response: Response | null = null;

    for (const model of candidateModels) {
      const payload: Record<string, unknown> = {
        contents: body.contents,
        systemInstruction: {
          parts: [{ text: SYSTEM_INSTRUCTION }],
        },
      };

      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:${endpointPath}`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(25_000),
          },
        );

        if (res.ok) {
          response = res;
          break;
        }

        if (res.status === 503 || res.status === 429 || res.status === 404) {
          continue;
        }
        response = res;
        break;
      } catch {
        // Retry next fallback model on transient network/timeout failure
      }
    }

    if (!response || !response.ok) {
      return NextResponse.json(
        { error: "Zeno AI upstream service is temporarily unavailable." },
        { status: response?.status || 503, headers: corsHeaders },
      );
    }

    if (isStream && response.body) {
      return new Response(response.body, {
        headers: {
          ...corsHeaders,
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        },
      });
    }

    const data = await response.json();
    return NextResponse.json(data, { headers: corsHeaders });
  } catch (error: unknown) {
    console.error("AI API Error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500, headers: corsHeaders },
    );
  }
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: corsHeaders,
  });
}
