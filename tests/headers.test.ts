import { describe, expect, it } from "vitest";
import config from "../next.config";

describe("next.config headers", () => {
  it("sends security headers on every route", async () => {
    const rules = (await config.headers?.()) ?? [];
    const everyRoute = rules.find((rule) => rule.source === "/:path*");
    const headers = Object.fromEntries((everyRoute?.headers ?? []).map(({ key, value }) => [key.toLowerCase(), value]));

    expect(headers).toMatchObject({
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-frame-options": "DENY",
      "content-security-policy": "frame-ancestors 'none'",
    });
  });

  it("does not advertise the framework", () => {
    expect(config.poweredByHeader).toBe(false);
  });
});
