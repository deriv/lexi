/// <reference lib="es2022.intl" />

/**
 * Splitting a long reply across several Slack messages.
 *
 * Slack displays a message's `text` comfortably up to a few thousand
 * characters and truncates far beyond that, so a long answer is posted as a
 * short run of messages rather than cut off.
 */

/** Characters per posted message. Well under Slack's hard ceiling. */
export const MESSAGE_CHUNK_LIMIT = 3500;

const FENCE = "```";

/**
 * Split a reply into message-sized pieces, preferring paragraph boundaries, then
 * line boundaries, and hard-cutting only when a single line exceeds the limit.
 *
 * A piece that ends inside a fenced code block gets the fence closed, and the
 * next piece reopens it — otherwise splitting a long reply mid-fence would
 * render the remainder of the message as code.
 */
export function chunkMessage(text: string, limit = MESSAGE_CHUNK_LIMIT): string[] {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError("Expected a positive chunk limit");
  const trimmed = text.trim();
  if (trimmed.length === 0) return [];
  if (trimmed.length <= limit) return [trimmed];

  const chunks: string[] = [];
  let current = "";
  const flush = (): void => {
    if (current.trim()) chunks.push(current.trim());
    current = "";
  };

  // Keep each complete block together if it fits. Only split the contents of
  // an oversized block, with space already reserved for both fences.
  const parts = trimmed.replace(/\r\n/g, "\n").split(FENCE);
  // With an odd number of markers, prefer a literal mention in prose over
  // stealing the opener of the next block. Leave a lone final marker alone.
  if (parts.length % 2 === 0) {
    const literal = parts.findIndex((part, i) =>
      part.endsWith(" ") && parts[i + 1]?.startsWith(" ") && part.slice(part.lastIndexOf("\n") + 1).trim(),
    );
    if (literal >= 0) {
      parts.splice(literal, 2, parts[literal] + FENCE + parts[literal + 1]);
    } else if (parts[parts.length - 1] === "") {
      parts.pop();
      parts[parts.length - 1] += FENCE;
    }
  }
  for (const [index, part] of parts.entries()) {
    if (index % 2 === 0) {
      let first = true;
      for (const piece of splitText(part, limit)) {
        if (!first || current.length + part.length > limit) flush();
        current += piece;
        first = false;
      }
      continue;
    }

    const block = FENCE + part + FENCE;
    if (current.length + block.length > limit) flush();
    if (block.length <= limit) {
      current += block;
      continue;
    }

    // Slack also accepts code starting directly after the opening fence.
    // Only repeat a short language label, never an arbitrary first line.
    const header = /^[\w.+#-]{0,32}\n/.exec(part)?.[0] ?? "";
    const prefix = FENCE + (header || "\n");
    const suffix = "\n" + FENCE;
    const room = limit - prefix.length - suffix.length;
    if (room < 2) {
      // Tiny limits cannot fit the wrapper and a full Unicode character.
      for (const piece of splitText(part, limit)) {
        if (piece.trim()) chunks.push(piece.trim());
      }
      continue;
    }
    const body = part.slice(header.length).replace(/\n[ \t]*$/, "");
    for (const piece of splitText(body, room, true)) {
      chunks.push(prefix + piece + suffix);
    }
  }
  flush();
  return chunks;
}

/** Consume the entire input, keeping whitespace inside code intact. */
function* splitText(text: string, limit: number, code = false): Generator<string> {
  while (text.length > limit) {
    if (!code) text = text.trimStart();
    if (text.length <= limit) break;
    const paragraph = text.lastIndexOf("\n\n", limit);
    // Keep a blank line on the preceding code chunk when space permits.
    const line = paragraph > 0 ? Math.min(paragraph + 1, limit) : text.lastIndexOf("\n", limit);
    if (line >= 0) {
      yield text.slice(0, line);
      text = text.slice(line + 1);
    } else {
      // Avoid splitting an emoji. Fall back to a code point when even one
      // grapheme would exceed the available space.
      const boundary = graphemes.segment(text).containing(limit)?.index;
      const end = boundary || (limit > 1 && /[\uD800-\uDBFF]/.test(text[limit - 1]) ? limit - 1 : limit);
      yield text.slice(0, end);
      text = text.slice(end);
    }
  }
  if (text) yield text;
}

const graphemes = new Intl.Segmenter();
