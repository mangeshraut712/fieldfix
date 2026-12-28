"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { highlightedPart, noPart, partSelection } from "@/lib/part-selection";
import { stepTitle } from "@/lib/step-title";
import { readAnalyzeResponse, readStartupMode } from "@/lib/analyze-response";
import { symptomHint, symptomSchema, type AnalyzeResult } from "@/lib/types";

const COLORS = ["#ffb020", "#4fc3f7", "#3ecf8e", "#f06292", "#b388ff", "#ff7043"];
const MAX_SIDE = 1024;

async function loadImage(src: string): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  // JPEG drops alpha. A neutral background keeps both black and white markings visible.
  context.fillStyle = "#808080";
  context.fillRect(0, 0, width, height);
  context.drawImage(img, 0, 0, width, height);
  return { dataUrl: canvas.toDataURL("image/jpeg", 0.88), width, height };
}

// Keep the label inside the photo without moving the detected part.
// SVG text bounds can change when the bundled font finishes loading.
function fitLabel(text: SVGTextElement | null) {
  const view = text?.ownerSVGElement?.viewBox.baseVal;
  if (!text || !view) return;
  const place = () => {
    const box = text.getBBox();
    if (!box.width || !box.height) return;
    const { width, height } = view;
    const pad = Math.min(2, width / 4, height / 4);
    const scale = Math.min(1, (width - 2 * pad) / box.width, (height - 2 * pad) / box.height);
    const left = Math.max(pad, Math.min(box.x, width - pad - box.width * scale));
    const top = Math.max(pad, Math.min(box.y, height - pad - box.height * scale));
    const transform = `translate(${left - box.x * scale} ${top - box.y * scale}) scale(${scale})`;
    if (text.getAttribute("transform") !== transform) text.setAttribute("transform", transform);
  };
  place();
  const observer = new ResizeObserver(place);
  observer.observe(text);
  return () => observer.disconnect();
}

export default function Home() {
  const [image, setImage] = useState<{ dataUrl: string; width: number; height: number } | null>(null);
  const [failedPick, setFailedPick] = useState<number | null>(null);
  const [symptom, setSymptom] = useState("");
  const symptomValid = symptomSchema.safeParse(symptom).success;
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selection, dispatch] = useReducer(partSelection, noPart);
  const active = highlightedPart(selection);
  const [picking, setPicking] = useState(false);
  const [serverMode, setServerMode] = useState<string>("");
  const analysis = useRef<AbortController | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pickSeq = useRef(0);
  const symptomSeq = useRef(0);
  const exampleSymptom = useRef(false);

  useEffect(() => {
    fetch("/api/analyze")
      .then(readStartupMode)
      .then((mode) => {
        if (mode) {
          // A completed diagnosis takes precedence over a late startup probe.
          setServerMode((current) => current || mode);
        }
      })
      .catch(() => {});
  }, []);

  function clearResult() {
    setResult(null);
    // A new analysis can return different parts even for the same photo.
    dispatch({ type: "reset" });
  }

  async function pick(src: string) {
    // Only the latest pick may update state; a slower earlier decode must not
    // overwrite a newer photo or leave a stale error behind.
    cancelAnalysis();
    const seq = ++pickSeq.current;
    clearResult();
    setError("");
    setPicking(true);
    setFailedPick(null);
    try {
      const loaded = await loadImage(src);
      if (seq === pickSeq.current) {
        // Clear only an untouched example after the replacement photo decodes.
        // Edits during decoding count as user input, even with identical text.
        if (src.startsWith("blob:") && exampleSymptom.current) {
          exampleSymptom.current = false;
          setSymptom("");
        }
        setImage(loaded);
      }
    } catch {
      // img.decode() rejects for formats the browser cannot draw (HEIC on most desktops, corrupt files).
      if (seq === pickSeq.current) {
        setImage(null);
        setFailedPick(seq);
      }
    } finally {
      if (seq === pickSeq.current) setPicking(false);
      if (src.startsWith("blob:")) URL.revokeObjectURL(src);
    }
  }

  function cancelAnalysis() {
    if (!analysis.current) return;
    analysis.current.abort();
    analysis.current = null;
    setBusy(false);
  }

  async function run() {
    if (!image || !symptomValid) return;
    // A response belongs to the photo and description submitted together.
    const request = new AbortController();
    analysis.current = request;
    const photo = pickSeq.current;
    const description = symptomSeq.current;
    const isCurrent = () => analysis.current === request &&
      photo === pickSeq.current && description === symptomSeq.current;
    setBusy(true);
    setError("");
    clearResult();
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        signal: request.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageDataUrl: image.dataUrl, symptom, width: image.width, height: image.height }),
      });
      const json = await readAnalyzeResponse(res);
      if (isCurrent()) {
        setServerMode(json.mode);
        setResult(json);
      }
    } catch (e) {
      if (isCurrent()) setError(e instanceof Error ? e.message : String(e));
    } finally {
      // An aborted request may settle after its replacement has already started.
      if (analysis.current === request) {
        analysis.current = null;
        setBusy(false);
      }
    }
  }

  const labels = [...new Set(result?.segments.map((s) => s.label) ?? [])];
  // A step can name a part SAM did not box. indexOf is -1 there, and COLORS[-1]
  // is undefined, so give it a neutral colour instead of borrowing a part's.
  const UNBOXED = "#9aa0a6";
  const color = (label: string) => (labels.includes(label) ? COLORS[labels.indexOf(label) % COLORS.length] : UNBOXED);

  return (
    <main>
      <header className="masthead">
        <div>
          <p className="manual-label">Photo repair manual</p>
          <h1>FieldFix</h1>
          <p className="lede">Show the damaged part. Describe the fault. Get a parts map and a repair plan.</p>
          {serverMode && (
            <p className={`mode mode-${serverMode}`}>
              {serverMode === "mock" ? "Demo mode: results are a sample diagnosis" : "Live analysis with the Meta Model API"}
            </p>
          )}
        </div>
        <figure className="figure">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/samples/derailleur.jpg" alt="Bicycle rear derailleur used in the sample repair" />
          <figcaption><b>Fig. 01</b> Bicycle rear derailleur · Sample</figcaption>
        </figure>
      </header>

      <div className="layout">
        <section className="bench" aria-label="Your part">
          <h2 className="step-head"><span className="n" aria-hidden="true">1</span>Photograph the part</h2>
          <div className="mat">
            {!image ? (
              <button type="button" className="drop" aria-describedby={failedPick !== null ? "photo-error" : undefined} onClick={() => fileRef.current?.click()}>
                <strong>Take or upload a photo</strong>
                <span>JPEG, PNG or WebP. Your browser shrinks it to 1024 px before upload.</span>
              </button>
            ) : (
              <div className="stage">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image.dataUrl} alt="Your photo" />
                {result && (
                  <svg viewBox={`0 0 ${image.width} ${image.height}`} preserveAspectRatio="none" aria-label="Detected parts">
                    {result.segments.map((s) => {
                      const on = !active || active === s.label;
                      const c = color(s.label);
                      return (
                        <g key={s.objectId} opacity={on ? 1 : 0.15}>
                          {s.path && s.pathOffset && (
                            <path d={s.path} transform={`translate(${s.pathOffset.x} ${s.pathOffset.y})`} fill={c} fillOpacity={0.35} stroke={c} strokeWidth={2} />
                          )}
                          <rect x={s.box.left} y={s.box.top} width={s.box.right - s.box.left} height={s.box.bottom - s.box.top} fill="none" stroke={c} strokeWidth={3} strokeDasharray={s.path ? "6 4" : undefined} rx={4} />
                          <text ref={fitLabel} x={s.box.left + 4} y={Math.max(16, s.box.top - 6)} fill={c} fontSize={18} fontWeight={700} stroke="#000" strokeWidth={0.6}>
                            {s.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                )}
              </div>
            )}
          </div>
          {/* A fast retry can fail within one render. Give each failure a fresh alert. */}
          {failedPick !== null && <p key={failedPick} id="photo-error" className="err" role="alert">Could not read that photo. Try a JPEG, PNG or WebP image.</p>}
          <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => {
              const file = e.target.files?.[0];
              // Reset so choosing the same file again still fires onChange.
              e.target.value = "";
              if (!file) return;
              pick(URL.createObjectURL(file));
            }} />
          {result && (
            <div className="parts" aria-label="Show one part">
              {labels.map((l) => (
                <button key={l} type="button" className="part" aria-pressed={selection.selected === l} style={{ "--swatch": color(l) } as React.CSSProperties} onClick={() => dispatch({ type: "toggle", part: l })}>
                  {l}
                </button>
              ))}
              {labels.length === 0 && <p className="hint">Segmentation found no parts in this photo.</p>}
            </div>
          )}

          <h2 className="step-head"><label htmlFor="symptom"><span className="n" aria-hidden="true">2</span> Describe the fault</label></h2>
          <textarea id="symptom" rows={3} aria-invalid={!symptomValid}
            aria-describedby={symptomValid ? undefined : "symptom-error"}
            placeholder="For example: the chain skips and won't shift to bigger gears" value={symptom}
            onInput={() => {
              // Replacing the whole example with identical text can skip React's onChange.
              exampleSymptom.current = false;
            }}
            onChange={(e) => {
            ++symptomSeq.current;
            exampleSymptom.current = false;
            setSymptom(e.target.value);
            clearResult();
            setError("");
            cancelAnalysis();
          }} />

          {!symptomValid && <p id="symptom-error" className="err" role="alert">{symptomHint}</p>}

          <div className="actions">
            <button type="button" className="primary" onClick={run} disabled={!image || busy || picking || !symptomValid}>{busy ? "Diagnosing…" : "Diagnose"}</button>
            {image && <button type="button" className="secondary" onClick={() => fileRef.current?.click()}>Change photo</button>}
            <button type="button" className="secondary" onClick={() => {
              exampleSymptom.current = true;
              pick("/samples/derailleur.jpg");
              setSymptom("chain skips and won't shift to bigger gears");
            }}>Try the bicycle example</button>
          </div>
          {!image && <p className="hint">Add a photo to diagnose, or try the bicycle example.</p>}
          {error && <p className="err" role="alert">{error}</p>}
        </section>

        <section className="sheet" aria-live="polite">
          {!result && !busy && (
            <div className="waiting">
              <h2>Your repair sheet</h2>
              <p>Add a photo and describe the fault to see</p>
              <ul>
                <li>the likely issue and how sure the model is</li>
                <li>safety notes and the tools you need</li>
                <li>repair steps, each linked to a part on your photo</li>
                <li>the manual excerpts the steps came from</li>
              </ul>
            </div>
          )}
          {busy && (
            <div className="waiting">
              <h2>Diagnosing</h2>
              <p>Identifying parts, outlining them on your photo and writing the repair steps. This takes 10 to 25 seconds.</p>
            </div>
          )}
          {result && (
            <>
              {result.mode === "mock" && <p className="demo-note">Demo mode: this is a sample diagnosis, not an analysis of your photo. Set META_API_KEY on the server for live results.</p>}
              <h2>{result.diagnosis.object}</h2>
              <p className="issue">
                <strong>Likely issue:</strong> {result.diagnosis.likelyIssue} <span className="confidence">({result.diagnosis.confidence} confidence)</span>
              </p>
              {result.diagnosis.safety.length > 0 && (
                <div className="safety">
                  <strong>Before you start</strong>
                  <ul>{result.diagnosis.safety.map((s) => <li key={s}>{s}</li>)}</ul>
                </div>
              )}
              {result.diagnosis.tools.length > 0 && <p className="tools"><strong>Tools:</strong> {result.diagnosis.tools.join(", ")}</p>}
              <h3>Repair steps</h3>
              <p className="hint">Steps for outlined parts can highlight those parts on your photo.</p>
              <ol className="steps" role="list">
                {result.diagnosis.steps.map((s, i) => {
                  const title = stepTitle(s.title);
                  const boxedPart = s.part && labels.includes(s.part) ? s.part : null;
                  return (
                    <li
                      key={i}
                      className={boxedPart && active === boxedPart ? "on" : ""}
                      data-part={boxedPart || undefined}
                      onClick={() => boxedPart && dispatch({ type: "select", part: boxedPart })}
                      onPointerEnter={(e) => {
                        // WebKit can synthesize a mouse enter after a tap scrolls to a manual.
                        if (boxedPart && e.pointerType !== "touch" && window.matchMedia("(any-hover: hover)").matches) {
                          dispatch({ type: "hover", part: boxedPart });
                        }
                      }}
                      onPointerLeave={(e) => e.pointerType !== "touch" && boxedPart && dispatch({ type: "hover", part: null })}
                      onFocus={() => boxedPart && dispatch({ type: "focus", part: boxedPart })}
                      onBlur={() => boxedPart && dispatch({ type: "focus", part: null })}
                    >
                      {boxedPart ? (
                        <button type="button" className="step-title" aria-pressed={selection.selected === boxedPart}>
                          {title || boxedPart}
                        </button>
                      ) : (
                        <span className="step-title">{title}</span>
                      )}
                      <div>{s.detail}</div>
                      {(s.part || s.sourceId) && (
                        <div className="step-part">
                          {s.part && (
                            <span>
                              <span className="dot" style={{ background: color(s.part) }} aria-hidden="true" />
                              {s.part}
                              {!boxedPart && " (not outlined on the photo)"}{" "}
                            </span>
                          )}
                          {s.sourceId && <a href={`#src-${s.sourceId}`} onClick={(e) => e.stopPropagation()}>Manual [{s.sourceId}]</a>}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
              <p className="stop"><strong>When to stop and call a pro:</strong> {result.diagnosis.whenToStop}</p>
              {result.sources.length > 0 && (
                <div className="sources">
                  <h3>Manual excerpts used</h3>
                  {result.sources.map((s) => (
                    <p key={s.id} id={`src-${s.id}`}>
                      [{s.id}] <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a>
                      {s.excerpt ? <span className="excerpt">{s.excerpt}</span> : null}
                    </p>
                  ))}
                </div>
              )}
              <dl className="run-details">
                <dt>Model</dt><dd>{result.model}</dd>
                <dt>Segmentation</dt><dd>{result.segmentation === "mock" ? "sample boxes (no SAM call)" : result.segmentation}</dd>
                {Object.keys(result.timingsMs).length > 0 && (
                  <><dt>Time</dt><dd>{Object.entries(result.timingsMs).map(([k, v]) => `${k} ${(v / 1000).toFixed(1)}s`).join(", ")}</dd></>
                )}
              </dl>
            </>
          )}
        </section>
      </div>
      <p className="footnote">
        Repair guidance is generated by AI and can be wrong. Unplug power and shut off water or gas before working. Sample photo: “Rear Derailleur Neos” by AKK, CC BY-SA 4.0, Wikimedia Commons.
      </p>
    </main>
  );
}
