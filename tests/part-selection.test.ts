import { expect, it } from "vitest";
import { highlightedPart, noPart, partSelection } from "../lib/part-selection";

it("restores the chosen chip when a step preview ends", () => {
  const pinned = partSelection(noPart, { type: "toggle", part: "chain" });
  for (const type of ["hover", "focus"] as const) {
    const preview = partSelection(pinned, { type, part: "gear" });
    expect(highlightedPart(preview)).toBe("gear");
    expect(preview.selected).toBe("chain");
    expect(highlightedPart(partSelection(preview, { type, part: null }))).toBe("chain");
  }
  expect(partSelection(pinned, { type: "toggle", part: "chain" })).toEqual(noPart);
});

it("lets keyboard focus and activation take over from a stationary pointer", () => {
  const hovered = partSelection(noPart, { type: "hover", part: "chain" });
  const focused = partSelection(hovered, { type: "focus", part: "gear" });
  expect(highlightedPart(focused)).toBe("gear");
  const selected = partSelection(focused, { type: "select", part: "gear" });
  expect(highlightedPart(partSelection(selected, { type: "focus", part: null }))).toBe("gear");
});

it("drops both the selection and temporary previews for a new result", () => {
  const state = { ...noPart, selected: "chain", hovered: "gear", focused: "derailleur" };
  expect(partSelection(state, { type: "reset" })).toEqual(noPart);
});

it("restores the stationary preview when the newer interaction ends", () => {
  for (const [first, second] of [["hover", "focus"], ["focus", "hover"]] as const) {
    const pinned = partSelection(noPart, { type: "toggle", part: "chain" });
    const older = partSelection(pinned, { type: first, part: "gear" });
    const newer = partSelection(older, { type: second, part: "derailleur" });
    expect(highlightedPart(newer)).toBe("derailleur");
    const restored = partSelection(newer, { type: second, part: null });
    expect(highlightedPart(restored)).toBe("gear");
    expect(highlightedPart(partSelection(restored, { type: first, part: null }))).toBe("chain");
  }
});
