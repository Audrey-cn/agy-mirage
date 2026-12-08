/**
 * Streaming splitter for inline <think>...</think> tags emitted by some models.
 * Must survive arbitrary TCP/SSE chunk boundaries, including tags cut mid-token.
 */
const OPEN_TAG = "<think>";
const CLOSE_TAG = "</think>";

export interface ThinkSegment {
  text: string;
  thought: boolean;
}

export class InlineThinkSplitter {
  hasExtracted = false;

  private buffer = "";
  private inThink = false;

  push(chunk: string): ThinkSegment[] {
    this.buffer += chunk;
    return this.drain(false);
  }

  flush(): ThinkSegment[] {
    return this.drain(true);
  }

  private drain(final: boolean): ThinkSegment[] {
    const out: ThinkSegment[] = [];

    for (;;) {
      if (this.inThink) {
        const index = indexOfTag(this.buffer, CLOSE_TAG);
        if (index >= 0) {
          const text = this.buffer.slice(0, index);
          this.buffer = this.buffer.slice(index + CLOSE_TAG.length);
          this.inThink = false;
          if (text) out.push({ text, thought: true });
          continue;
        }
        if (final) {
          if (this.buffer) out.push({ text: this.buffer, thought: true });
          this.buffer = "";
          break;
        }
        const cut = this.buffer.length - partialSuffix(this.buffer, CLOSE_TAG);
        if (cut > 0) {
          out.push({ text: this.buffer.slice(0, cut), thought: true });
          this.buffer = this.buffer.slice(cut);
        }
        break;
      }

      const index = indexOfTag(this.buffer, OPEN_TAG);
      if (index >= 0) {
        const text = this.buffer.slice(0, index);
        this.buffer = this.buffer.slice(index + OPEN_TAG.length);
        this.inThink = true;
        this.hasExtracted = true;
        if (text) out.push({ text, thought: false });
        continue;
      }
      if (final) {
        if (this.buffer) out.push({ text: this.buffer, thought: false });
        this.buffer = "";
        break;
      }
      const cut = this.buffer.length - partialSuffix(this.buffer, OPEN_TAG);
      if (cut > 0) {
        out.push({ text: this.buffer.slice(0, cut), thought: false });
        this.buffer = this.buffer.slice(cut);
      }
      break;
    }

    return out;
  }
}

function indexOfTag(buffer: string, tag: string): number {
  return buffer.toLowerCase().indexOf(tag);
}

/** Length of the longest suffix of `buffer` that is a proper prefix of `tag`. */
function partialSuffix(buffer: string, tag: string): number {
  const lower = buffer.toLowerCase();
  const max = Math.min(tag.length - 1, lower.length);
  for (let length = max; length > 0; length--) {
    if (lower.endsWith(tag.slice(0, length))) return length;
  }
  return 0;
}
