import { describe, expect, it } from "vitest";
import { isTestAddress } from "./addresses";

describe("test addresses never get real email", () => {
  it.each(["a@example.com", "x@test.vayro.app", "y@test.vayro", "z@foo.test", "q@bar.invalid"])("%s is a test address", (e) => expect(isTestAddress(e)).toBe(true));
  it.each(["sami@gmail.com", "contact@vayrocard.company", "a@exampleshop.com"])("%s is real", (e) => expect(isTestAddress(e)).toBe(false));
});
