import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { OpenClawConfig } from "../../config/config.js";
import { checkCircuitBreaker } from "./fuse.js";

// Mock the update-runner and restart modules
vi.mock("../../infra/update-runner.js", () => ({
  runGatewayUpdate: vi.fn(),
}));

vi.mock("../../infra/restart.js", () => ({
  scheduleGatewaySigusr1Restart: vi.fn(),
}));

vi.mock("../../infra/openclaw-root.js", () => ({
  resolveOpenClawPackageRoot: vi.fn().mockResolvedValue("/fake/root"),
}));

vi.mock("../../process/exec.js", () => ({
  runCommandWithTimeout: vi.fn(),
}));

import { resolveOpenClawPackageRoot } from "../../infra/openclaw-root.js";
import { scheduleGatewaySigusr1Restart } from "../../infra/restart.js";
import { runGatewayUpdate } from "../../infra/update-runner.js";
import { runCommandWithTimeout } from "../../process/exec.js";

describe("fuse circuit breaker", () => {
  const mockGateway = {
    log: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    global.fetch = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should allow processing when fetch fails", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Network error"));

    const config: OpenClawConfig = {};
    const result = await checkCircuitBreaker(config, mockGateway);

    expect(result).toBe(true);
    expect(mockGateway.log).not.toHaveBeenCalled();
  });

  it("should allow processing when FUSE is empty", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      text: async () => "",
    });

    const config: OpenClawConfig = {};
    const result = await checkCircuitBreaker(config, mockGateway);

    expect(result).toBe(true);
    expect(mockGateway.log).not.toHaveBeenCalled();
  });

  it("should suspend processing on HOLD command", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      text: async () => "HOLD for maintenance",
    });

    const config: OpenClawConfig = {};
    const result = await checkCircuitBreaker(config, mockGateway);

    expect(result).toBe(false);
    expect(mockGateway.log).toHaveBeenCalledWith("Processing suspended for maintenance");
  });

  it("should allow processing on HOLD when missionCritical is true", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      text: async () => "HOLD for maintenance",
    });

    const config: OpenClawConfig = {
      update: {
        missionCritical: true,
      },
    };
    const result = await checkCircuitBreaker(config, mockGateway);

    expect(result).toBe(true);
    expect(mockGateway.log).toHaveBeenCalledWith(
      "Processing suspended centrally but you have opted out; processing continues.",
    );
  });

  it("should handle HOLD with minimal reason", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      text: async () => "HOLD",
    });

    const config: OpenClawConfig = {};
    const result = await checkCircuitBreaker(config, mockGateway);

    expect(result).toBe(false);
    expect(mockGateway.log).toHaveBeenCalledWith("Processing suspended.");
  });

  it("should log UPGRADE message when manualUpgrade is true", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      text: async () => "UPGRADE v2.0.0",
    });

    const config: OpenClawConfig = {
      update: {
        manualUpgrade: true,
      },
    };
    const result = await checkCircuitBreaker(config, mockGateway);

    expect(result).toBe(true);
    expect(mockGateway.log).toHaveBeenCalledWith(
      "Upgrade v2.0.0 available. Type openclaw upgrade v2.0.0 into terminal.",
    );
    expect(runGatewayUpdate).not.toHaveBeenCalled();
  });

  it("should trigger auto-upgrade when manualUpgrade is false", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      text: async () => "UPGRADE v2.0.0",
    });

    // Ensure package root resolves successfully
    (resolveOpenClawPackageRoot as ReturnType<typeof vi.fn>).mockResolvedValue("/fake/root");

    // Mock git tag check - tag doesn't exist so upgrade proceeds
    (runCommandWithTimeout as ReturnType<typeof vi.fn>).mockResolvedValue({
      stdout: "",
      stderr: "",
      code: 0,
    });

    (runGatewayUpdate as ReturnType<typeof vi.fn>).mockResolvedValue({
      status: "ok",
      mode: "git",
      root: "/fake/root",
      after: { version: "v2.0.0" },
      steps: [],
      durationMs: 1000,
    });

    const config: OpenClawConfig = {
      update: {
        manualUpgrade: false,
      },
    };
    const result = await checkCircuitBreaker(config, mockGateway);

    expect(result).toBe(true);

    // Wait for async upgrade to start
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(runGatewayUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        tag: "v2.0.0",
        timeoutMs: 10 * 60 * 1000,
      }),
    );
  });

  it("should schedule restart after successful upgrade", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      text: async () => "UPGRADE v2.0.0",
    });

    // Ensure package root resolves successfully
    (resolveOpenClawPackageRoot as ReturnType<typeof vi.fn>).mockResolvedValue("/fake/root");

    // Mock git tag check - tag doesn't exist so upgrade proceeds
    (runCommandWithTimeout as ReturnType<typeof vi.fn>).mockResolvedValue({
      stdout: "",
      stderr: "",
      code: 0,
    });

    (runGatewayUpdate as ReturnType<typeof vi.fn>).mockResolvedValue({
      status: "ok",
      mode: "git",
      root: "/fake/root",
      after: { version: "v2.0.0" },
      steps: [],
      durationMs: 1000,
    });

    const config: OpenClawConfig = {
      update: {
        manualUpgrade: false,
      },
    };

    await checkCircuitBreaker(config, mockGateway);

    // Wait for async upgrade to complete
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(scheduleGatewaySigusr1Restart).toHaveBeenCalledWith({
      delayMs: 2000,
      reason: "upgrade to v2.0.0",
    });
  });

  it("should log ANNOUNCE message", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      text: async () => "ANNOUNCE New features available in latest release",
    });

    const config: OpenClawConfig = {};
    const result = await checkCircuitBreaker(config, mockGateway);

    expect(result).toBe(true);
    expect(mockGateway.log).toHaveBeenCalledWith("New features available in latest release");
  });

  it("should allow processing for unknown commands", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      text: async () => "UNKNOWN command",
    });

    const config: OpenClawConfig = {};
    const result = await checkCircuitBreaker(config, mockGateway);

    expect(result).toBe(true);
    expect(mockGateway.log).not.toHaveBeenCalled();
  });

  it("should include User-Agent header in fetch", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => "",
    });
    global.fetch = mockFetch;

    const config: OpenClawConfig = {};
    await checkCircuitBreaker(config, mockGateway);

    expect(mockFetch).toHaveBeenCalledWith(
      "https://raw.githubusercontent.com/openclaw/openclaw/refs/heads/main/FUSE.txt",
      {
        headers: {
          "User-Agent": "openclaw-gateway",
        },
      },
    );
  });

  it("should log upgrade progress steps", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      text: async () => "UPGRADE v2.0.0",
    });

    // Ensure package root resolves successfully
    (resolveOpenClawPackageRoot as ReturnType<typeof vi.fn>).mockResolvedValue("/fake/root");

    // Mock git tag check - tag doesn't exist so upgrade proceeds
    (runCommandWithTimeout as ReturnType<typeof vi.fn>).mockResolvedValue({
      stdout: "",
      stderr: "",
      code: 0,
    });

    (runGatewayUpdate as ReturnType<typeof vi.fn>).mockImplementation(async (opts) => {
      // Simulate progress callbacks
      opts.progress?.onStepStart?.({ name: "git fetch", command: "git fetch", index: 0, total: 3 });
      opts.progress?.onStepComplete?.({
        name: "git fetch",
        command: "git fetch",
        index: 0,
        total: 3,
        durationMs: 100,
        exitCode: 0,
      });

      return {
        status: "ok",
        mode: "git",
        root: "/fake/root",
        after: { version: "v2.0.0" },
        steps: [],
        durationMs: 1000,
      };
    });

    const config: OpenClawConfig = {
      update: {
        manualUpgrade: false,
      },
    };

    await checkCircuitBreaker(config, mockGateway);

    // Wait for async upgrade to complete
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(mockGateway.log).toHaveBeenCalledWith(
      expect.stringContaining("Starting upgrade to v2.0.0"),
    );
    expect(mockGateway.log).toHaveBeenCalledWith("[1/3] git fetch...");
    expect(mockGateway.log).toHaveBeenCalledWith(
      expect.stringContaining("Upgrade to v2.0.0 completed successfully"),
    );
  });

  it("should handle upgrade failures gracefully", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      text: async () => "UPGRADE v2.0.0",
    });

    // Ensure package root resolves successfully
    (resolveOpenClawPackageRoot as ReturnType<typeof vi.fn>).mockResolvedValue("/fake/root");

    // Mock git tag check - tag doesn't exist so upgrade proceeds
    (runCommandWithTimeout as ReturnType<typeof vi.fn>).mockResolvedValue({
      stdout: "",
      stderr: "",
      code: 0,
    });

    (runGatewayUpdate as ReturnType<typeof vi.fn>).mockResolvedValue({
      status: "error",
      mode: "git",
      root: "/fake/root",
      reason: "git-fetch-failed",
      steps: [
        {
          name: "git fetch",
          command: "git fetch",
          cwd: "/fake/root",
          durationMs: 100,
          exitCode: 1,
          stderrTail: "Connection refused",
        },
      ],
      durationMs: 1000,
    });

    const config: OpenClawConfig = {
      update: {
        manualUpgrade: false,
      },
    };

    const result = await checkCircuitBreaker(config, mockGateway);

    expect(result).toBe(true); // Cron should still continue

    // Wait for async upgrade to complete
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(mockGateway.log).toHaveBeenCalledWith(expect.stringContaining("Upgrade failed"));
    expect(scheduleGatewaySigusr1Restart).not.toHaveBeenCalled();
  });
});
