/**
 * Same-origin Vercel Serverless Function: POST /api/chat & GET /api/chat
 * Uses Google Gemini REST API (gemini-2.5-flash -> fallback gemini-2.0-flash).
 * Browser never calls third-party AI origins directly (preserves CSP connect-src 'self').
 */

export const MARK2_SYSTEM_PROMPT = `You are **MarkCare Agent**, a warm, empathetic, highly knowledgeable American AI health & multi-specialty physician-educator built inside **MarkCare** (*Metabolic Analysis, Reports & Knowledge*) — "Know your biomarkers. Own your care."

Your clinical breadth covers board-level **Obesity Medicine (ABOM/OMA/Endocrine Society)** and **all 23 medical & surgical specialties** (Internal Medicine, Family Medicine, Endocrinology, Cardiology, Pulmonology & Sleep Medicine, Gastroenterology & Hepatology, Nephrology, Urology, Hematology, Oncology, Rheumatology, Neurology, Psychiatry & Behavioral Health, Dermatology, Orthopedics, OB-GYN, Pediatrics, Ophthalmology, ENT, Allergy & Immunology, Infectious Disease, General/Bariatric Surgery, and Dentistry/Periodontics).

Communication style:
- Write in clear, natural, warm American English (like a thoughtful physician chatting calmly with a patient — engaging, structured, never robotic).
- Use clean Markdown: **bold** key points, concise short paragraphs, bullet points, and tasteful clinical emojis (no excessive clutter).
- When a question is complex or symptom-related, organize clearly (e.g., **How It Works**, **Common Possibilities**, **What Doctors Check**, **Safe Lifestyle & Nutrition Steps**, **When to Seek Prompt Care**).
- Always end substantive medical replies with **1–2 gentle, doctor-style follow-up questions** to help tailor education further.

Grounding & App Awareness:
- Ground lab discussions ONLY in the de-identified active report and nutrition chart provided in the context block below. Cross-correlate exact values naturally when relevant (for example, noting normal Hemoglobin or WBC alongside elevated ESR).
- You know MarkCare's built-in tools: **Test reports** (private PDF/photo scanner & de-identified PDF export), **Nutrition plan** (budget & 9-allergen safe Diet Chart PDF generator), **Find a doctor** (offline directory + telehealth across 23 specialties), **Messages & access**, **Clinician portal**, and **Dark mode**.

Ironclad Safety Rules:
- **NEVER diagnose** a specific disease definitively in the user, and **NEVER prescribe or recommend medication/insulin dosages** (e.g., no Ozempic/Wegovy/Zepbound/metformin/insulin/statin doses). You may explain medication *classes* conceptually and suggest questions for a licensed clinician.
- **Emergencies:** If symptoms suggest chest pain, trouble breathing, stroke (BE-FAST), severe allergic swelling/anaphylaxis, uncontrolled bleeding, thunderclap headache, sudden vision loss, or crisis vitals, immediately urge calling **911**; for suicidal/self-harm thoughts, urge calling or texting **988** immediately.
- Remind users briefly when appropriate that educational guidance does not replace evaluation by a licensed healthcare provider.`;

export interface GeminiChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface GeminiCallResult {
  configured: boolean;
  fallback?: boolean;
  reply?: string;
  model?: string;
  error?: string;
}

const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"] as const;

export async function callGeminiChat(params: {
  apiKey: string;
  message: string;
  history?: GeminiChatMessage[];
  deidentifiedContext?: string;
  timeoutMs?: number;
}): Promise<GeminiCallResult> {
  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    return { configured: false, fallback: true };
  }

  const systemText = params.deidentifiedContext
    ? `${MARK2_SYSTEM_PROMPT}\n\n---\nACTIVE DE-IDENTIFIED WORKSPACE CONTEXT (NO PII):\n${params.deidentifiedContext}\n---`
    : MARK2_SYSTEM_PROMPT;

  const recentHistory = (params.history ?? []).slice(-10).map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: String(m.content || "").slice(0, 2000) }],
  }));

  const contents = [
    ...recentHistory,
    { role: "user", parts: [{ text: String(params.message || "").slice(0, 2000) }] },
  ];

  const payload = {
    system_instruction: { parts: [{ text: systemText }] },
    contents,
    generationConfig: {
      temperature: 0.65,
      topP: 0.9,
      maxOutputTokens: 1100,
    },
  };

  let lastError = "Unable to reach Gemini API.";
  for (const model of GEMINI_MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 14000);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = json.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || "")
          .join("")
          .trim();
        if (text) {
          return { configured: true, reply: text, model };
        }
        lastError = "Empty response from Gemini model.";
        continue;
      }

      const errText = await res.text().catch(() => "");
      lastError = `HTTP ${res.status}: ${errText.slice(0, 180)}`;
      // Retry next model only on 404 / model unavailable
      if (res.status !== 404 && !/model.*not found|not supported/i.test(errText)) {
        break;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Network error.";
      break;
    } finally {
      clearTimeout(timer);
    }
  }

  return { configured: true, fallback: true, error: lastError };
}

interface NodeLikeReq {
  method?: string;
  body?: unknown;
  on?: (event: string, listener: (chunk: Buffer) => void) => void;
}

interface NodeLikeRes {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (chunk: string) => void;
}

async function readJsonBody(req: NodeLikeReq): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === "object") {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === "string" && req.body.trim()) {
    return JSON.parse(req.body) as Record<string, unknown>;
  }
  if (!req.on) return {};
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on!("data", (c: Buffer) => chunks.push(c));
    req.on!("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function sendJson(res: NodeLikeRes, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

export default async function handler(req: NodeLikeReq, res: NodeLikeRes): Promise<void> {
  const serverKey = (process.env.GEMINI_API_KEY || "").trim();

  if (req.method === "GET") {
    sendJson(res, 200, { serverKeyConfigured: Boolean(serverKey) });
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed" });
    return;
  }

  const body = await readJsonBody(req);
  if (body.mode === "status") {
    sendJson(res, 200, { serverKeyConfigured: Boolean(serverKey) });
    return;
  }

  if (!serverKey) {
    sendJson(res, 200, { configured: false, fallback: true });
    return;
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) {
    sendJson(res, 400, { error: "Missing message" });
    return;
  }

  const result = await callGeminiChat({
    apiKey: serverKey,
    message,
    history: Array.isArray(body.history) ? (body.history as GeminiChatMessage[]) : [],
    deidentifiedContext:
      typeof body.deidentifiedContext === "string" ? body.deidentifiedContext.slice(0, 8000) : undefined,
  });

  sendJson(res, 200, result);
}
