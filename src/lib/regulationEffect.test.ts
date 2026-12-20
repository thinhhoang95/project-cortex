import { describe, expect, it } from "vitest";

import { delayedFlights, delaysKey } from "@/lib/regulationEffect";

describe("delayedFlights", () => {
  it("keeps the flights with a delay", () => {
    expect(delayedFlights({ " 12 ": 5, "13": 0, "14": Number.NaN, "": 3, "15": 7.5 })).toEqual({ "12": 5, "15": 7.5 });
    expect(delayedFlights(null)).toEqual({});
  });
});

describe("delaysKey", () => {
  it("does not depend on the order of the flights", () => {
    expect(delaysKey({ b: 2, a: 1 })).toBe(delaysKey({ a: 1, b: 2 }));
    expect(delaysKey({ a: 1 })).not.toBe(delaysKey({ a: 2 }));
  });
});
