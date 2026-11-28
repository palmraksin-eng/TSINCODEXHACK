import { expect, test } from "vitest";
import { createTokenCounter, describeResponseEnd } from "./diagnostics.js";

test("distinguishes a Realtime interruption from a reply that hits the output cap", () => {
  expect(describeResponseEnd({ status: "cancelled", status_details: { reason: "turn_detected" } }))
    .toBe("cancelled — the server detected a new turn (turn_detected)");
  expect(describeResponseEnd({ status: "incomplete", status_details: { reason: "max_output_tokens" } }))
    .toBe("incomplete — the output token limit was reached (max_output_tokens)");
  expect(describeResponseEnd({ status: "completed" })).toBe("completed");
});

test("totals per-response input and output usage and ignores duplicates", () => {
  const count = createTokenCounter();
  expect(count({ id: "first", usage: { input_tokens: 110, output_tokens: 12 } }, "event-1"))
    .toEqual({ input: 110, output: 12 });
  expect(count({ id: "first", usage: { input_tokens: 110, output_tokens: 12 } }, "duplicate"))
    .toEqual({ input: 110, output: 12 });
  expect(count({ id: "second", status: "cancelled", usage: { input_tokens: 90, output_tokens: 2 } }, "event-2"))
    .toEqual({ input: 200, output: 14 });
  expect(count({ id: "third" }, "event-3")).toEqual({ input: 200, output: 14 });
});
