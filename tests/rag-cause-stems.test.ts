import { describe, expect, it } from "vitest";
import { stem } from "@/lib/rag";

// Unit-level guard for the cause-form retrieval regression in tests/rag.test.ts.
describe("rag cause stems", () => {
  it("maps every cause form to the derailleur manual's verb", () => {
    expect(stem("cause")).toBe("cause");
    expect(stem("causes")).toBe("cause");
    expect(stem("caused")).toBe("cause");
    expect(stem("causing")).toBe("cause");
  });
});
