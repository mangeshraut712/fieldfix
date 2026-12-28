# FieldFix

Take a photo of something broken, say what is wrong, and get a map of the parts plus repair steps you can follow. Each step points at the part it touches and at the manual excerpt it came from, when one applies.

Built for the Meta Global AI Developer Hackathon 2026 (Indie track, "Build for Your World").

[Open the website](https://fieldfix-roan.vercel.app)

Open the bicycle example and compare each highlighted part with the suggested step. Use the fixtures to inspect the response format.

[Application](app) · [Sample data](data) · [Response tests](tests/analyze-response.test.ts)

## What it does

1. **Upload a photo** (phone camera works). The browser shrinks it to 1024 px before upload. If your description exceeds 500 characters, you can shorten it before the photo is sent.
2. **Identify.** Muse Spark 1.3 names the object and up to four visible parts that matter for the problem.
3. **Segment.** SAM 3.1 on Meta Model API finds each part and returns boxes and pixel masks. One request per part, run in parallel.
4. **Retrieve.** A small BM25 search over five public repair manuals picks the excerpts that match. Search treats “O-ring”, “O‑ring” and “O ring” as the same part. Chain-wear readings such as `.5%` and `0.50%` match the same excerpt as `0.5%`.
5. **Diagnose.** Muse Spark 1.3 looks at the photo again with the parts and excerpts and returns structured JSON: likely issue, confidence, safety notes, tools, steps, and when to stop and call a pro.
6. **Overlay.** The UI draws the masks over the photo. Hover or focus a step to preview its part. Click a part chip or activate a step title with Enter or Space to keep that selection. Click the selected chip again to show all parts. Each new analysis starts with all parts visible. The manual link is a separate control.

To check keyboard navigation in mock mode, diagnose the bicycle example and select the **gear** chip. Tab to **Check the hanger** to preview the derailleur. Tab again to the manual link and press Enter. The page should jump to the excerpt and leave **gear** selected. In the accessibility tree, each step should be a list item with its title button and citation listed separately.

Steps that name a part or cite an excerpt the model was not given are cleaned up before they reach the UI.

## Models and endpoints

Checked against the Meta Model API docs (dev.meta.ai/docs) and `GET /v1/models` on 2026-11-02.

| Use | Model | Endpoint |
| --- | --- | --- |
| Identify and diagnose (vision + structured output) | `muse-spark-1.3` | `POST https://api.meta.ai/v1/chat/completions` via Vercel AI SDK `@ai-sdk/openai-compatible` |
| Part segmentation | `sam-3.1` | `POST https://api.meta.ai/v1/responses` (streamed), decoded with `@meta-sam/parser` |

## Stack

Next.js 15 (App Router), React 19, TypeScript, Vercel AI SDK 7 (`generateText` with `Output.object` and a Zod schema), OpenAI SDK for the SAM Responses stream, `@meta-sam/parser`, Vitest.

## Setup

```bash
npm install
cp .env.example .env.local   # add META_API_KEY to go live
npm run dev                  # http://localhost:3000
```

| Variable | Default | Notes |
| --- | --- | --- |
| `META_API_KEY` | empty | Meta Model API key. Empty means mock mode. |
| `META_BASE_URL` | `https://api.meta.ai/v1` | Any OpenAI-compatible base URL. |
| `META_MODEL` | `muse-spark-1.3` | Try `muse-wonder-1.0` for harder cases. |
| `META_SAM_MODEL` | `sam-3.1` | Segmentation model. |
| `FIELDFIX_MOCK` | empty | Set to `1` to force mock mode with a key present. |

### Mock mode

With no key, the app still runs end to end with canned output for the bike sample. The header shows “Demo mode” and the diagnosis includes a sample notice. The boxes use fixed positions. If the startup check fails, the header waits for a valid diagnosis before showing a mode. A late startup response cannot override the mode of a completed diagnosis. Use it for UI work and CI.

### Check transparent uploads in mock mode

Upload a transparent PNG with black and white markings. Both should remain visible against gray in the preview. The browser sends that same resized JPEG when you click **Diagnose**. Repeat with an opaque photo to check that its background stays intact.

## Architecture

```
browser (app/page.tsx)
  resize to 1024px -> POST /api/analyze {imageDataUrl, symptom, width, height}
app/api/analyze/route.ts   validates input (zod), calls lib/pipeline.analyze
lib/pipeline.ts
  identify()      lib/model.ts    Muse Spark -> {object, parts[]}
  retrieve()      lib/rag.ts      BM25 over data/manuals/*.md
  in parallel:
    segmentParts() lib/segment.ts SAM 3.1 per part -> boxes + mask paths
    diagnose()     lib/model.ts   Muse Spark -> Diagnosis (zod schema)
  sanitize()      drops made-up part labels and citations
```

Typical live timings on the sample: identify about 2 s, SAM about 2 s, diagnosis 11 to 15 s.

## Tests

```bash
npm run typecheck && npm test && npm run build
```

To check retries in mock mode, throttle the network and start a diagnosis.
Edit the description or choose a new photo before the response arrives.
The browser should stop waiting and let you diagnose the current inputs
as soon as the photo is ready. Cancelling the file picker leaves the
original request running. Stopping the browser request does not guarantee
that processing on the server has stopped.

Tests cover config and mock switching, retrieval quality on each manual, the pipeline wiring with stubbed model calls, citation cleanup, and SAM parsing against a real `sam-3.1` response saved in `tests/fixtures`.

For a layout regression check, run the bicycle example in mock mode at 320 px and 881 px wide. After selecting **Diagnose**, use the browser inspector to replace the text in a part button and the model value under the repair steps with `FD_9000_SERIES_LEFT_MOUNTING_BRACKET_12345`. Both labels should stay within their columns, wrapping as needed without clipping or horizontal page scrolling. Selecting the part should dim the other outlines, and selecting it again should restore them.

## Demo script (about 2 minutes)

1. Open the app. Point at the LIVE badge.
2. Click **Try the bicycle example**. The symptom fills in: "chain skips and won't shift to bigger gears". Click **Diagnose**.
3. While it runs (about 15 s), explain the four stages.
4. Show the masks on the photo. Click a part chip to isolate it.
5. Hover steps 2 and 6: the derailleur lights up, and the citation points to the Park Tool guide.
6. Scroll to "When to stop" and the source links.
7. Choose **Change photo** and select a photo of a faucet or laptop vent. Check that the untouched bicycle description clears only once the new photo loads. Try the example again with an unreadable image and confirm the description stays until a valid replacement loads. Type a new description and change the photo again to confirm your own text stays in place before running the live demo. Repeat by selecting the entire example and pasting the same text in one step. The replacement should stay when the photo changes.

## Manuals

`data/manuals` holds short paraphrased notes from public guides (Park Tool, EPA WaterSense, HP support, Whirlpool), each with its source URL. They are summaries for retrieval, not copies of the originals. Add a Markdown file with the same front matter to extend coverage.

## Limits

- Repair advice is AI-generated and can be wrong. The app always shows a stop point, plus safety notes whenever the model returns any.
- Five manuals is a small corpus. Problems outside it get steps without citations.
- SAM sometimes finds no match for a part name; the UI says so instead of guessing.

## Credits

Sample photo: "Rear Derailleur Neos" by AKK, CC BY-SA 4.0, via Wikimedia Commons.

## License

MIT

[Repository guide](REPOSITORY_GUIDE.md) · [Contributing](CONTRIBUTING.md) · [Agent instructions](AGENTS.md)
