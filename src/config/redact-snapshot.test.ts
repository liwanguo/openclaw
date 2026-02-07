import { describe, expect, it } from "vitest";
import type { ConfigFileSnapshot } from "./types.openclaw.js";
import {
  REDACTED_SENTINEL,
  redactConfigSnapshot,
  restoreRedactedValues,
} from "./redact-snapshot.js";

function makeSnapshot(params: {
  raw: string;
  config: Record<string, unknown>;
}): ConfigFileSnapshot {
  return {
    path: "/tmp/openclaw.json5",
    exists: true,
    raw: params.raw,
    parsed: params.config,
    valid: true,
    config: params.config,
    issues: [],
    warnings: [],
    legacyIssues: [],
  };
}

describe("redactConfigSnapshot", () => {
  it("redacts only sensitive key values in raw config text", () => {
    const token = "shared-secret";
    const snapshot = makeSnapshot({
      raw: `{
  token: "${token}",
  label: "${token}",
  nested: {
    password: "${token}"
  }
}`,
      config: {
        token,
        label: token,
        nested: { password: token },
      },
    });

    const redacted = redactConfigSnapshot(snapshot);
    expect(redacted.raw).toContain(`token: "${REDACTED_SENTINEL}"`);
    expect(redacted.raw).toContain(`password: "${REDACTED_SENTINEL}"`);
    expect(redacted.raw).toContain(`label: "${token}"`);
  });
});

describe("restoreRedactedValues", () => {
  it("restores only sensitive sentinel fields from the original object", () => {
    const restored = restoreRedactedValues(
      {
        token: REDACTED_SENTINEL,
        label: REDACTED_SENTINEL,
        nested: { password: REDACTED_SENTINEL },
      },
      {
        token: "original-token",
        label: "user-label",
        nested: { password: "original-password" },
      },
    ) as {
      token: string;
      label: string;
      nested: { password: string };
    };

    expect(restored.token).toBe("original-token");
    expect(restored.nested.password).toBe("original-password");
    expect(restored.label).toBe(REDACTED_SENTINEL);
  });
});
