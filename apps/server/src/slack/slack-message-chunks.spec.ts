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
});
