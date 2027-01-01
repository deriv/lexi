import { describe, it, expect } from "vitest";
import { chunkMessage } from "./slack-message-chunks";

describe("chunkMessage", () => {
  it("keeps a short message whole and drops an empty one", () => {
    expect(chunkMessage("hello")).toEqual(["hello"]);
    expect(chunkMessage("   ")).toEqual([]);
  });

  it("splits on paragraph boundaries within the limit", () => {
    expect(chunkMessage("aaaa\n\nbbbb", 6)).toEqual(["aaaa", "bbbb"]);
  });

  it("keeps the end of a full chunk when it adds the closing fence", () => {
    const code = "x".repeat(3490) + "END!";
    const pieces = chunkMessage("```ts\n" + code + "\n```");
    expect(pieces).toEqual(["```ts\n" + "x".repeat(3490) + "\n```", "```ts\nEND!\n```"]);
  });

  it("preserves indented lines and blank lines across several messages", () => {
    const lines = ["if ready:", "    first()", "", "    second()", "    third()", "done()"];
    const pieces = chunkMessage("```py\n" + lines.join("\n") + "\n```", 23);
    expect(pieces.length).toBeGreaterThan(2);
    for (const piece of pieces) {
      expect(piece.startsWith("```py\n")).toBe(true);
      expect(piece.endsWith("\n```")).toBe(true);
      expect(piece.length).toBeLessThanOrEqual(23);
    }
    expect(pieces.map((piece) => piece.slice(6, -4)).join("\n")).toBe(lines.join("\n"));
  });

  it("keeps the surrounding prose and the next block outside a split fence", () => {
    const text = "Before\n```ts\nfirst()\nsecond()\n```\nAfter\n```ok```";
    expect(chunkMessage(text, 18)).toEqual([
      "Before",
      "```ts\nfirst()\n```",
      "```ts\nsecond()\n```",
      "After\n```ok```",
    ]);
  });

  it("keeps a Unicode character intact at a hard cut", () => {
    expect(chunkMessage("```\nabc🚀xyz\n```", 12)).toEqual(["```\nabc\n```", "```\n🚀xy\n```", "```\nz\n```"]);
  });

  it("closes and reopens a code fence cut across pieces", () => {
    const text = "```ts\n" + Array.from({ length: 6 }, (_, i) => `line ${i}`).join("\n") + "\n```";
    const pieces = chunkMessage(text, 30);
    expect(pieces.length).toBeGreaterThan(1);
    for (const piece of pieces) {
      expect((piece.match(/```/g) ?? []).length % 2).toBe(0);
      expect(piece.length).toBeLessThanOrEqual(30);
    }
  });

  it("does not repeat same-line Slack code as a language label", () => {
    const pieces = chunkMessage("```const x = 1;\n" + "y".repeat(3492) + "\n```");
    expect(pieces).toEqual(["```\nconst x = 1;\n```", "```\n" + "y".repeat(3492) + "\n```"]);
  });

  it("keeps the fences around a long first line of code", () => {
    const pieces = chunkMessage("```" + "x".repeat(3494) + "\n```");
    expect(pieces).toEqual(["```\n" + "x".repeat(3492) + "\n```", "```\nxx\n```"]);
  });

  it("uses the full limit after paragraph breaks and code blocks", () => {
    expect(chunkMessage("aaaa\n\nbbbbbb\ncccc", 6)).toEqual(["aaaa", "bbbbbb", "cccc"]);
    expect(chunkMessage("aaaa\n\nbbbb\n\ncccc", 10)).toEqual(["aaaa\n\nbbbb", "cccc"]);
    expect(chunkMessage("```ok```\n" + "a".repeat(18), 18)).toEqual(["```ok```", "a".repeat(18)]);
  });

  it("keeps a full-width indented code line after a blank line", () => {
    const text = "```py\r\n    first()\r\n\r\n    second()\r\n    third()\r\n  ```";
    expect(chunkMessage(text, 22)).toEqual([
      "```py\n    first()\n\n```",
      "```py\n    second()\n```",
      "```py\n    third()\n```",
    ]);
  });

  it("does not pair a literal marker with the next block or double a trailing marker", () => {
    const code = "```ts\nconst a = 1;\nconst b = 2;\n```";
    expect(chunkMessage("Use ``` for code:\n" + code, 35)).toEqual(["Use ``` for code:", code]);
    expect(chunkMessage("a".repeat(25) + "\n```", 20)).toEqual(["a".repeat(20), "aaaaa\n```"]);
  });

  it("keeps a multi-code-point emoji together when it fits", () => {
    expect(chunkMessage("```\nab🇺🇸cd\n```", 12)).toEqual(["```\nab\n```", "```\n🇺🇸\n```", "```\ncd\n```"]);
  });

  it("rejects invalid limits and skips whitespace-only fallback messages", () => {
    expect(() => chunkMessage("text", 0)).toThrow(RangeError);
    expect(chunkMessage("```longlang\n" + "\n".repeat(10) + "code\n```", 9)).toEqual(["longlang", "code"]);
  });
});
