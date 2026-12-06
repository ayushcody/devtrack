import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  keepCompleteSentences,
  readGroqReply,
  readGroqText,
} from "@/lib/groq-response";

const completion = (content: string | null, finish_reason: string | null) => ({
  choices: [{ message: { content }, finish_reason }],
});

// Real cut-off reply from openai/gpt-oss-120b at max_tokens: 300 (#4198).
const CUT_SUMMARY =
  "Great work keeping a 6-day streak while merging 23 PRs. " +
  "Your activity shows a clear upward trend, and the quick 1.6";

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  warn.mockRestore();
});

describe("readGroqReply", () => {
  it("returns a complete reply without warning", () => {
    expect(readGroqReply(completion("Done.", "stop"), "test")).toEqual({
      content: "Done.",
      truncated: false,
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('flags finish_reason "length" as truncated and says which feature hit it', () => {
    expect(
      readGroqReply(completion("Half a", "length"), "personality")
    ).toEqual({ content: "Half a", truncated: true });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("personality reply was cut off at max_tokens")
    );
  });

  it("flags an empty reply when reasoning used the whole budget", () => {
    expect(readGroqReply(completion("", "length"), "test")).toEqual({
      content: "",
      truncated: true,
    });
  });

  it("handles a missing or malformed body", () => {
    for (const data of [
      null,
      undefined,
      {},
      { choices: [] },
      completion(null, null),
    ]) {
      expect(readGroqReply(data, "test")).toEqual({
        content: "",
        truncated: false,
      });
    }
  });
});

describe("readGroqText", () => {
  it("returns a complete reply trimmed", () => {
    expect(readGroqText(completion("  All good.\n", "stop"), "test")).toBe(
      "All good."
    );
  });

  it("drops the unfinished sentence of a cut-off reply", () => {
    expect(readGroqText(completion(CUT_SUMMARY, "length"), "test")).toBe(
      "Great work keeping a 6-day streak while merging 23 PRs."
    );
  });

  it("returns an empty string when a cut-off reply has no complete sentence", () => {
    expect(readGroqText(completion("", "length"), "test")).toBe("");
    expect(
      readGroqText(completion('{"easy": ["What is', "length"), "test")
    ).toBe("");
  });
});

describe("keepCompleteSentences", () => {
  it("doesn't treat a decimal point as the end of a sentence", () => {
    expect(keepCompleteSentences("Average merge time is 1.6 days")).toBe("");
  });

  it("keeps closing quotes and brackets after the end mark", () => {
    expect(keepCompleteSentences('You said "ship it." Then you')).toBe(
      'You said "ship it."'
    );
    expect(keepCompleteSentences("Nice (really!) and then")).toBe(
      "Nice (really!)"
    );
  });

  it("keeps text that already ends with a complete sentence", () => {
    expect(keepCompleteSentences("One. Two? Three!")).toBe("One. Two? Three!");
  });

  it("treats the Devanagari danda as the end of a sentence", () => {
    // Hindi replies end sentences with "।", not ".", so a cut-off Hindi reply
    // used to lose every sentence and the summary was dropped.
    expect(
      keepCompleteSentences(
        "आपने इस हफ्ते 23 PR मर्ज किए। आपकी स्ट्रीक 6 दिन की है। औसत मर्ज"
      )
    ).toBe("आपने इस हफ्ते 23 PR मर्ज किए। आपकी स्ट्रीक 6 दिन की है।");
    expect(keepCompleteSentences("पहला वाक्य॥ दूसरा अधूरा")).toBe("पहला वाक्य॥");
  });

  it("still handles Hindi text that mixes danda and Latin punctuation", () => {
    expect(
      keepCompleteSentences("बहुत बढ़िया! आपका औसत 1.6 दिन है। अगला हफ्ता")
    ).toBe("बहुत बढ़िया! आपका औसत 1.6 दिन है।");
  });
});

describe("readGroqText with a Hindi reply", () => {
  it("keeps the complete sentences of a cut-off Hindi reply", () => {
    expect(
      readGroqText(
        completion("आपकी स्ट्रीक 6 दिन की है। इस हफ्ते आपने कई", "length"),
        "test"
      )
    ).toBe("आपकी स्ट्रीक 6 दिन की है।");
  });
});
