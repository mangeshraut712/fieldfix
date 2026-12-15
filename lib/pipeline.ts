import type { MetaConfig } from "./config";
import { diagnose, identify } from "./model";
import { MOCK_DIAGNOSIS, MOCK_IDENTIFY, mockSegments } from "./mock";
import { loadManuals, retrieve } from "./rag";
import { segmentParts } from "./segment";
import type { AnalyzeResult, Diagnosis } from "./types";

export interface AnalyzeInput {
  imageDataUrl: string;
  symptom: string;
  width: number;
  height: number;
}

export interface Deps {
  identify: typeof identify;
  segmentParts: typeof segmentParts;
  diagnose: typeof diagnose;
}

const realDeps: Deps = { identify, segmentParts, diagnose };

/** Map a model-written label back to the canonical one, ignoring case and surrounding spaces. */
function canonical(value: string | null, known: string[]): string | null {
  if (!value) return null;
  const key = value.trim().toLowerCase();
  return known.find((k) => k.trim().toLowerCase() === key) ?? null;
}

/** Drop citations and part links the model made up. */
export function sanitize(d: Diagnosis, partLabels: string[], sourceIds: string[]): Diagnosis {
  return {
    ...d,
    steps: d.steps.map((s) => ({
      ...s,
      part: canonical(s.part, partLabels),
      sourceId: canonical(s.sourceId, sourceIds),
    })),
  };
}

/**
 * The identify schema allows repeats ("chain", " Chain"). Each repeat would
 * cost another SAM call and render a second box with the same React key.
 */
export function uniqueParts(parts: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const label = part.trim();
    const key = label.toLowerCase();
    if (!label || seen.has(key)) continue;
    seen.add(key);
    out.push(label);
  }
  return out;
}

export async function analyze(cfg: MetaConfig, input: AnalyzeInput, deps: Deps = realDeps): Promise<AnalyzeResult> {
  const t: Record<string, number> = {};
  const time = async <T>(k: string, f: () => Promise<T>) => {
    const s = Date.now();
    try {
      return await f();
    } finally {
      t[k] = Date.now() - s;
    }
  };
  const manuals = loadManuals();

  if (cfg.mode === "mock") {
    // The diagnosis below is the canned bike sample, and its steps cite
    // park-rd-adjust and park-chain-wear. Folding input.symptom into the query
    // lets a faucet or washer symptom evict park-chain-wear, so sanitize blanks
    // that citation and the sheet shows an unrelated manual.
    const sources = retrieve(`${MOCK_IDENTIFY.object} shifting chain`, manuals);
    return {
      mode: "mock",
      model: "mock",
      segmentation: "mock",
      segments: mockSegments(input.width, input.height),
      diagnosis: sanitize(MOCK_DIAGNOSIS, MOCK_IDENTIFY.parts, sources.map((s) => s.id)),
      sources,
      timingsMs: {},
    };
  }

  const id = await time("identify", () => deps.identify(cfg, input.imageDataUrl, input.symptom));
  const parts = uniqueParts(id.parts);
  const sources = retrieve(`${id.object} ${parts.join(" ")} ${input.symptom}`, manuals);
  const [segments, diagnosis] = await Promise.all([
    time("segment", () => deps.segmentParts(cfg, input.imageDataUrl, parts)),
    time("diagnose", () => deps.diagnose(cfg, input.imageDataUrl, input.symptom, parts, sources)),
  ]);
  return {
    mode: "live",
    model: cfg.model,
    segmentation: cfg.samModel,
    segments,
    diagnosis: sanitize(diagnosis, parts, sources.map((s) => s.id)),
    sources,
    timingsMs: t,
  };
}
