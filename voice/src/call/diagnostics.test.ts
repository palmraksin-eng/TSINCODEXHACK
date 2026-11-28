import { expect, test } from "vitest";
import { describeResponseEnd } from "./diagnostics.js";

test("distinguishes a Realtime interruption from a reply that hits the output cap", () => {
  expect(describeResponseEnd({ status: "cancelled", status_details: { reason: "turn_detected" } }))
    .toBe("cancelled — the server detected a new turn (turn_detected)");
  expect(describeResponseEnd({ status: "incomplete", status_details: { reason: "max_output_tokens" } }))
    .toBe("incomplete — the output token limit was reached (max_output_tokens)");
  expect(describeResponseEnd({ status: "completed" })).toBe("completed");
});
