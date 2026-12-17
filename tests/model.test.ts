import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  generateText: vi.fn(),
  createOpenAICompatible: vi.fn(),
  chatModel: vi.fn((id: string) => ({ modelId: id })),
}));

vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateText: mocks.generateText,
}));
vi.mock("@ai-sdk/openai-compatible", () => ({
  createOpenAICompatible: mocks.createOpenAICompatible,
}));

import type { MetaConfig } from "@/lib/config";
import { buildDiagnosisPrompt, diagnose, identify } from "@/lib/model";

const cfg: MetaConfig = {
  apiKey: "test-key",
  baseURL: "https://api.meta.ai/v1",
  model: "muse-spark-1.3",
  samModel: "sam-3.1",
  mode: "live",
};
const image = "data:image/png;base64,AAAA";

beforeEach(() => {
  mocks.generateText.mockReset();
  mocks.createOpenAICompatible.mockReset();
  mocks.chatModel.mockClear();
  mocks.createOpenAICompatible.mockReturnValue(mocks.chatModel);
});

describe("buildDiagnosisPrompt", () => {
  it("falls back when the symptom, parts and sources are empty", () => {
    const prompt = buildDiagnosisPrompt("", [], []);
    expect(prompt).toContain("Reported problem: not given");
    expect(prompt).toContain("Part labels found in the photo: none");
    expect(prompt).toContain("(no matching manual excerpt)");
  });

  it("lists every source by id in order and joins the part labels", () => {
    const prompt = buildDiagnosisPrompt("squeal", ["belt", "pulley"], [
      { id: "a", title: "Belt", url: "u1", excerpt: "Check tension." },
      { id: "b", title: "Pulley", url: "u2", excerpt: "Inspect bearing." },
    ]);
    expect(prompt).toContain("Part labels found in the photo: belt, pulley");
    expect(prompt).toContain("[a] Belt\nCheck tension.\n\n[b] Pulley\nInspect bearing.");
    expect(prompt.indexOf("[a]")).toBeLessThan(prompt.indexOf("[b]"));
    expect(prompt.endsWith("Put safety warnings first.")).toBe(true);
  });
});

describe("identify", () => {
  it("calls the Meta provider with the photo and low reasoning effort", async () => {
    const output = { object: "bicycle", parts: ["chain"] };
    mocks.generateText.mockResolvedValue({ output });
    await expect(identify(cfg, image, "chain skips")).resolves.toBe(output);

    expect(mocks.createOpenAICompatible).toHaveBeenCalledWith({
      name: "meta",
      baseURL: cfg.baseURL,
      apiKey: cfg.apiKey,
      supportsStructuredOutputs: true,
    });
    expect(mocks.chatModel).toHaveBeenCalledWith("muse-spark-1.3");
    const call = mocks.generateText.mock.calls[0]![0];
    expect(call.model).toEqual({ modelId: "muse-spark-1.3" });
    expect(call.providerOptions).toEqual({ meta: { reasoningEffort: "low" } });
    expect(call.messages).toEqual([
      {
        role: "user",
        content: [
          { type: "text", text: "Reported problem: chain skips" },
          { type: "image", image },
        ],
      },
    ]);
  });

  it("says the problem was not given when the symptom is blank", async () => {
    mocks.generateText.mockResolvedValue({ output: {} });
    await identify(cfg, image, "");
    expect(mocks.generateText.mock.calls[0]![0].messages[0].content[0].text).toBe("Reported problem: not given");
  });

  it("propagates provider failures", async () => {
    mocks.generateText.mockRejectedValue(new Error("401"));
    await expect(identify(cfg, image, "x")).rejects.toThrow("401");
  });
});

describe("diagnose", () => {
  it("sends the diagnosis prompt with the photo and medium reasoning effort", async () => {
    const output = { summary: "Worn chain" };
    mocks.generateText.mockResolvedValue({ output });
    const sources = [{ id: "chain-wear", title: "Chain", url: "u", excerpt: "Measure stretch." }];
    await expect(diagnose(cfg, image, "skips", ["chain"], sources)).resolves.toBe(output);

    const call = mocks.generateText.mock.calls[0]![0];
    expect(call.providerOptions).toEqual({ meta: { reasoningEffort: "medium" } });
    expect(call.system).toContain("never invents facts");
    expect(call.messages[0].content).toEqual([
      { type: "text", text: buildDiagnosisPrompt("skips", ["chain"], sources) },
      { type: "image", image },
    ]);
  });
});
