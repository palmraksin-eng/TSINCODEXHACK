import { expect, test } from "vitest";
import { rulesPlaceholder } from "./index";

test("loads the rules placeholder", () => {
  expect(rulesPlaceholder).toBe(true);
});
