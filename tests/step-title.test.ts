import { expect, it } from "vitest";
import { stepTitle } from "../lib/step-title";

it.each(["2.5 mm spacer", "0.25 mm label", "2.5-inch sample", "Check the label"])(
  "preserves the unnumbered title %s",
  title => expect(stepTitle(title)).toBe(title),
);

it.each(["1. Check the label", "12.Check the label"])(
  "removes the step number from %s",
  title => expect(stepTitle(title)).toBe("Check the label"),
);

it("removes only the list prefix before a decimal", () => {
  expect(stepTitle("3. 2.5 cm label")).toBe("2.5 cm label");
});

it("lets a blank outlined step use the part label", () => {
  expect(stepTitle("   ")).toBe("");
  expect(stepTitle("  2.  Check the rim  ")).toBe("Check the rim");
});
