import { describe, expect, it, vi } from "vitest";
import { withRetry } from "./retry";

describe("withRetry", () => {
  it("returns the first success without retrying", async () => {
    const fn = vi.fn().mockResolvedValue("ok");
    await expect(withRetry(fn, 3, 1)).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("retries after failures and returns the later success", async () => {
    const fn = vi.fn().mockRejectedValueOnce(new Error("hiccup")).mockRejectedValueOnce(new Error("hiccup")).mockResolvedValue("ok");
    await expect(withRetry(fn, 3, 1)).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("gives up after the last try with the last error", async () => {
    const fn = vi.fn().mockRejectedValueOnce(new Error("first")).mockRejectedValueOnce(new Error("second")).mockRejectedValue(new Error("last"));
    await expect(withRetry(fn, 3, 1)).rejects.toThrow("last");
    expect(fn).toHaveBeenCalledTimes(3);
  });
});
