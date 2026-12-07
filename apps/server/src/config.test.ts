import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";

describe("loadConfig", () => {
  it("T09: defaults to 127.0.0.1:7400 when the environment is empty", () => {
    const result = loadConfig({});

    expect(result).toEqual({
      ok: true,
      config: {
        host: "127.0.0.1",
        port: 7400,
        allowedHosts: ["127.0.0.1:7400", "localhost:7400"],
      },
    });
  });

  it("derives the allowed hosts from the configured port", () => {
    const result = loadConfig({ MORELIFE_PORT: "8123" });

    expect(result.ok && result.config.allowedHosts).toEqual(["127.0.0.1:8123", "localhost:8123"]);
  });

  it("accepts an IPv6 loopback host", () => {
    const result = loadConfig({ MORELIFE_HOST: "::1" });

    expect(result.ok && result.config.host).toBe("::1");
  });

  it.each([
    ["MORELIFE_PORT", "abc"],
    ["MORELIFE_PORT", "0"],
    ["MORELIFE_PORT", "70000"],
    ["MORELIFE_PORT", "80.5"],
    ["MORELIFE_PORT", ""],
    ["MORELIFE_HOST", ""],
    ["MORELIFE_HOST", "localhost"],
    ["MORELIFE_HOST", "example.com"],
  ])("T10: rejects %s=%j with an error naming the variable", (name, value) => {
    const result = loadConfig({ [name]: value });

    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain(name);
  });
});

it("S03 gate: a failing test blocks the PR", () => {
  expect(1).toBe(2);
});
