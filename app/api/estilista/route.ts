// Estilista IA: la llamada a Claude se hace SOLO aquí, en el servidor.
// La clave se lee de ANTHROPIC_API_KEY (sin NEXT_PUBLIC_) y nunca llega al navegador.
// El navegador no puede elegir el modelo, las instrucciones ni los límites: solo envía fotos.

import Anthropic from "@anthropic-ai/sdk";
import { NextRequest, NextResponse } from "next/server";
import { catalog, GARMENT_CATEGORIES } from "@/lib/ia/catalog";

export const runtime = "nodejs";
export const maxDuration = 60;

const MODEL = "claude-sonnet-4-6";
const MAX_TOKENS = 1000;

// Vercel corta las peticiones cerca de 4,5 MB.
const MAX_BODY_CHARS = 4_000_000;
const MAX_IMAGE_CHARS = 2_500_000;

// Límite de uso. Vive en memoria: en Vercel cada instancia cuenta por separado,
// así que frena el abuso casual pero no reemplaza un límite de gasto en la consola de Anthropic.
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_IP = 8;
const MAX_PER_INSTANCE = 60;
const hits = new Map<string, number[]>();
let globalHits: number[] = [];

function allowRequest(ip: string): boolean {
  const now = Date.now();
  const recent = (list: number[]) => list.filter((t) => now - t < WINDOW_MS);
  globalHits = recent(globalHits);
  const mine = recent(hits.get(ip) ?? []);
  if (mine.length >= MAX_PER_IP || globalHits.length >= MAX_PER_INSTANCE) return false;
  mine.push(now);
  globalHits.push(now);
  hits.set(ip, mine);
  if (hits.size > 5000) hits.clear();
  return true;
}

// Rechaza llamadas que no vengan de la propia web. Un atacante puede falsificar este
// encabezado fuera del navegador, por eso se combina con el límite de uso.
function isSameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

type ImageMediaType = "image/jpeg" | "image/png" | "image/webp" | "image/gif";

function parseDataUrl(value: unknown): { media_type: ImageMediaType; data: string } | null {
  if (typeof value !== "string" || value.length > MAX_IMAGE_CHARS) return null;
  const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return null;
  return { media_type: match[1] as ImageMediaType, data: match[2] };
}

const TRYON_SYSTEM = `Eres una estilista personal de moda de lujo con 20 años de experiencia en colorimetría y morfología corporal. Analiza las dos imágenes: la primera es la foto de la persona, la segunda es la prenda. Responde ÚNICAMENTE con un objeto JSON válido y sin texto adicional, siguiendo esta estructura exacta:
{
  "description": "descripción visual cálida y detallada (2-3 oraciones) de cómo se ve la prenda en esta persona específica",
  "favoredParts": ["parte del cuerpo que favorece 1", "parte 2", "parte 3"],
  "accessories": "sugerencia concreta de accesorios",
  "shoes": "sugerencia concreta de calzado",
  "complementaryColors": "colores que completan el look",
  "verdict": "veredicto final inspirador en 1-2 oraciones",
  "stars": número entero del 1 al 5
}`;

function recsSystem(): string {
  const catalogStr = catalog
    .map((i) => `ID:${i.id} | "${i.name}" | ${i.category} | Colores: ${i.colors.join(", ")} | ${i.price}`)
    .join("\n");
  return `Eres una estilista personal experta en colorimetría y morfología corporal. Analiza la foto de la persona y selecciona las 3 prendas del catálogo que mejor le favorezcan. Responde ÚNICAMENTE con un objeto JSON válido y sin texto adicional:
{
  "analysis": {
    "skinTone": "descripción del tono de piel y su paleta favorecida",
    "bodyType": "silueta percibida en 3-5 palabras",
    "style": "estilo general percibido en 3-5 palabras"
  },
  "recommendations": [
    {
      "productId": número (del catálogo),
      "compatibility": número del 72 al 97,
      "reason": "razón personalizada de 2-3 oraciones mencionando piel, silueta o cabello específicamente",
      "highlight": "beneficio más destacado en máximo 7 palabras"
    }
  ]
}

Catálogo disponible:
${catalogStr}`;
}

interface Body {
  mode?: unknown;
  photo?: unknown;
  garmentId?: unknown;
  garmentImage?: unknown;
  garmentCategory?: unknown;
}

function buildRequest(body: Body): { system: string; content: Anthropic.ContentBlockParam[] } | null {
  const photo = parseDataUrl(body.photo);
  if (!photo) return null;
  const photoBlock: Anthropic.ContentBlockParam = { type: "image", source: { type: "base64", ...photo } };

  if (body.mode === "recs") {
    return {
      system: recsSystem(),
      content: [
        photoBlock,
        { type: "text", text: "Analiza mi foto y recomiéndame las 3 prendas del catálogo que más me favorezcan con un análisis personalizado y detallado." },
      ],
    };
  }

  if (body.mode !== "tryon") return null;

  if (body.garmentId !== undefined && body.garmentId !== null) {
    const garment = catalog.find((c) => c.id === body.garmentId);
    if (!garment) return null;
    return {
      system: TRYON_SYSTEM,
      content: [
        photoBlock,
        { type: "image", source: { type: "url", url: garment.image.replace("?w=400", "?w=600") } },
        { type: "text", text: `Analiza cómo se vería "${garment.name}" (${garment.category}, disponible en: ${garment.colors.join(", ")}) en esta persona. Sé cálida, visual y específica como una estilista de lujo.` },
      ],
    };
  }

  const custom = parseDataUrl(body.garmentImage);
  const category = GARMENT_CATEGORIES.find((c) => c === body.garmentCategory);
  if (!custom || !category) return null;
  return {
    system: TRYON_SYSTEM,
    content: [
      photoBlock,
      { type: "image", source: { type: "base64", ...custom } },
      { type: "text", text: `Analiza cómo se vería esta prenda personalizada de tipo ${category} en esta persona. Sé cálida, visual y específica como una estilista de lujo.` },
    ],
  };
}

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return fail("Solicitud no permitida.", 403);

  if (!process.env.ANTHROPIC_API_KEY) return fail("El estilista IA no está disponible en este momento.", 503);

  const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "desconocida";
  if (!allowRequest(ip)) return fail("Has hecho muchas consultas seguidas. Intenta de nuevo en unos minutos.", 429);

  const raw = await req.text();
  if (raw.length > MAX_BODY_CHARS) return fail("Las imágenes son demasiado grandes.", 413);

  let body: Body;
  try {
    body = JSON.parse(raw) as Body;
  } catch {
    return fail("Solicitud inválida.", 400);
  }

  const request = body && typeof body === "object" ? buildRequest(body) : null;
  if (!request) return fail("Solicitud inválida.", 400);

  try {
    const client = new Anthropic({ timeout: 45_000, maxRetries: 1 });
    const message = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: request.system,
      messages: [{ role: "user", content: request.content }],
    });
    const text = message.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text;
    if (message.stop_reason === "refusal" || !text) {
      return fail("La estilista IA no pudo analizar estas imágenes.", 502);
    }
    return NextResponse.json({ text });
  } catch (error) {
    // Al visitante nunca se le muestran detalles internos; al registro solo va el código.
    const status = error instanceof Anthropic.APIError ? error.status : undefined;
    console.error("estilista: fallo al llamar a la IA, estado", status ?? "sin respuesta");
    if (error instanceof Anthropic.RateLimitError) return fail("La estilista IA está muy ocupada. Intenta en unos minutos.", 429);
    return fail("El estilista IA no está disponible en este momento.", 502);
  }
}
