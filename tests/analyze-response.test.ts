import { describe, expect, it } from "vitest";
import { MOCK_DIAGNOSIS } from "@/lib/mock";
import type { AnalyzeResult } from "@/lib/types";
import { readAnalyzeResponse, readStartupMode } from "@/lib/analyze-response";

describe("the analysis page response reader", () => {
  it.each([502, 504])("describes a non-JSON HTTP %i without exposing a JSON parse error", async (status) => {
    await expect(readAnalyzeResponse(new Response("<html>upstream unavailable</html>", { status })))
      .rejects.toThrow(`The server could not complete the analysis (${status}). Please try again.`);
  });

  it("keeps the route's useful validation message", async () => {
    await expect(readAnalyzeResponse(Response.json({ error: "Use 500 characters or fewer for the symptom description." }, { status: 400 })))
      .rejects.toThrow("Use 500 characters or fewer for the symptom description.");
  });

  it("does not turn a missing error payload into a property access failure", async () => {
    await expect(readAnalyzeResponse(Response.json(null, { status: 503 })))
      .rejects.toThrow("(503)");
  });

  it("explains an unreadable successful response", async () => {
    await expect(readAnalyzeResponse(new Response("not JSON")))
      .rejects.toThrow("The server returned an unreadable answer");
  });

  it("keeps the route's JSON 502 error message", async () => {
    const message = "The model call failed. Try again, or check the server logs.";
    await expect(readAnalyzeResponse(Response.json({ error: message }, { status: 502 }))).rejects.toThrow(message);
  });

  it("shows the HTTP status when an error message is empty", async () => {
    await expect(readAnalyzeResponse(Response.json({ error: "" }, { status: 400 }))).rejects.toThrow("(400)");
  });

  it.each([null, "unexpected answer", {}, { error: "not an analysis" }])(
    "explains a successful JSON response that is not an analysis: %j",
    async (value) => {
      await expect(readAnalyzeResponse(Response.json(value)))
        .rejects.toThrow("The server returned an unreadable answer. Please try again.");
    },
  );

  it("explains an incomplete successful analysis rather than rendering missing fields", async () => {
    const result: AnalyzeResult = { mode: "mock", model: "mock", segmentation: "mock", diagnosis: MOCK_DIAGNOSIS, segments: [], sources: [], timingsMs: {} };
    await expect(readAnalyzeResponse(Response.json({ ...result, diagnosis: { object: result.diagnosis.object } })))
      .rejects.toThrow("The server returned an unreadable answer. Please try again.");
    await expect(readAnalyzeResponse(Response.json({ ...result, segments: null })))
      .rejects.toThrow("The server returned an unreadable answer. Please try again.");
  });

  it("returns successful analysis data unchanged", async () => {
    const result: AnalyzeResult = { mode: "mock", model: "mock", segmentation: "mock", diagnosis: MOCK_DIAGNOSIS, segments: [], sources: [], timingsMs: {} };
    await expect(readAnalyzeResponse(Response.json(result))).resolves.toEqual(result);
  });
});

describe("startup analysis mode", () => {
  it.each(["live", "mock"] as const)("accepts %s before a diagnosis", async mode => {
    expect(await readStartupMode(Response.json({ mode }))).toBe(mode);
  });

  it("ignores errors, missing fields and unknown modes", async () => {
    for (const response of [
      Response.json({ mode: "live" }, { status: 503 }),
      Response.json({}),
      Response.json({ mode: "unknown" }),
      new Response("offline"),
    ]) {
      expect(await readStartupMode(response)).toBeUndefined();
    }
  });
});
