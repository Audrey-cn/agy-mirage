import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CapabilityStore, ErrorLogStore, type InspectorRecord } from "../src/index.js";

describe("v0.3 CapabilityStore & ErrorLogStore", () => {
  it("persists probed capabilities across restarts and preserves manual user overrides", () => {
    const dir = mkdtempSync(join(tmpdir(), "mirage-cap-"));
    try {
      const store1 = new CapabilityStore(dir);
      const probed = store1.recordProbe({
        upstreamId: "mimo",
        model: "mimo-v2.6-pro[1M]",
        supportsImages: true,
        supportsTools: true,
        supportsThinking: true,
        respectsThinkingBudget: false,
        supportsPromptCache: true,
        latencyMs: 320,
      });
      expect(probed.model).toBe("mimo-v2.6-pro");
      expect(probed.source).toBe("probe");
      expect(probed.respectsThinkingBudget).toBe(false);

      // User manually disables thinking on this model
      store1.setManualOverride({ upstreamId: "mimo", model: "mimo-v2.6-pro", supportsThinking: false });

      // Reload from disk (simulating restart) and run another automatic probe
      const store2 = new CapabilityStore(dir);
      store2.recordProbe({
        upstreamId: "mimo",
        model: "mimo-v2.6-pro",
        supportsImages: false,
        supportsTools: true,
        supportsThinking: true,
        latencyMs: 280,
      });
      const after = store2.get("mimo", "mimo-v2.6-pro");
      expect(after?.source).toBe("manual");
      expect(after?.supportsThinking).toBe(false);
      expect(after?.supportsImages).toBe(true);
      expect(after?.latencyMs).toBe(280);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("persists only notable/error records in redacted form across restarts", () => {
    const dir = mkdtempSync(join(tmpdir(), "mirage-errlog-"));
    try {
      const logs = new ErrorLogStore(dir);
      const baseRecord: InspectorRecord = {
        id: "r1",
        timestamp: new Date().toISOString(),
        slotId: "ds",
        upstreamId: "u1",
        upstreamName: "DeepSeek",
        protocol: "openai",
        targetModel: "deepseek-chat",
        isStream: true,
        statusCode: 200,
        totalMs: 120,
        hasImages: false,
        imageCount: 0,
        toolCount: 0,
        sanitizations: [],
        failoverAttempts: [],
      };
      // Normal 200 record should NOT be persisted to error log
      logs.recordIfNotable(baseRecord);
      expect(logs.list()).toHaveLength(0);

      // 429 error record SHOULD be persisted
      logs.recordIfNotable({
        ...baseRecord,
        id: "r2",
        statusCode: 429,
        errorMessage: "Rate limited",
        sanitizations: [{ rule: "transient_retry", detail: "Retried" }],
      });

      const reloaded = new ErrorLogStore(dir);
      expect(reloaded.list()).toHaveLength(1);
      expect(reloaded.list()[0]?.id).toBe("r2");
      expect(reloaded.list()[0]?.statusCode).toBe(429);

      reloaded.clear();
      expect(new ErrorLogStore(dir).list()).toHaveLength(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
