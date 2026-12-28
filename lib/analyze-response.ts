import { z } from "zod";
import { diagnosisSchema, type AnalyzeResult } from "./types";

const unreadable = "The server returned an unreadable answer. Please try again.";

// The page reads these fields immediately after a successful request. Reuse the
// diagnosis contract and check the surrounding response before updating state.
const analysisResponseSchema = z.object({
  mode: z.enum(["live", "mock"]),
  model: z.string(),
  segmentation: z.string(),
  diagnosis: diagnosisSchema,
  segments: z.array(z.object({
    label: z.string(),
    objectId: z.string(),
    box: z.object({ left: z.number(), top: z.number(), right: z.number(), bottom: z.number() }),
    path: z.string().optional(),
    pathOffset: z.object({ x: z.number(), y: z.number() }).optional(),
  })),
  sources: z.array(z.object({ id: z.string(), title: z.string(), url: z.string(), excerpt: z.string() })),
  timingsMs: z.record(z.string(), z.number()),
}) satisfies z.ZodType<AnalyzeResult>;

/** Read JSON route errors while tolerating text/HTML errors from an upstream host. */
export async function readAnalyzeResponse(response: Response): Promise<AnalyzeResult> {
  const fallback = `The server could not complete the analysis (${response.status}). Please try again.`;
  let json;
  try {
    json = await response.json();
  } catch {
    throw new Error(response.ok ? unreadable : fallback);
  }
  if (!response.ok) {
    const message = json?.error;
    throw new Error(typeof message === "string" && message.trim() ? message : fallback);
  }
  if (!analysisResponseSchema.safeParse(json).success) throw new Error(unreadable);
  return json;
}

/** A missing or failed status probe does not establish that live analysis is available. */
export async function readStartupMode(response: Response): Promise<AnalyzeResult["mode"] | undefined> {
  if (!response.ok) return;
  const data = await response.json().catch(() => null);
  return analysisResponseSchema.shape.mode.safeParse(data?.mode).data;
}
