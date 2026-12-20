import { beforeEach, describe, expect, it } from "vitest";

import { useDraftChoice } from "@/components/drafts/useDraftChoice";

describe("the draft under study", () => {
  beforeEach(() => useDraftChoice.setState({ date: null, plan: null }));

  it("starts with the default of the day and then stays on the chosen draft", () => {
    const { settle, choose } = useDraftChoice.getState();
    settle("2023-07-16", ["base", "a"], "base");
    expect(useDraftChoice.getState().plan).toBe("base");
    choose("2023-07-16", "a");
    settle("2023-07-16", ["base", "a"], "base"); // another page opens
    expect(useDraftChoice.getState().plan).toBe("a");
  });

  it("gives way when the draft is gone or the day is another one", () => {
    const { settle, choose } = useDraftChoice.getState();
    choose("2023-07-16", "a");
    settle("2023-07-16", ["base"], "base");
    expect(useDraftChoice.getState()).toMatchObject({ date: "2023-07-16", plan: "base" });
    choose("2023-07-16", "base");
    settle("2023-07-17", ["base"], null); // a plan of the same name on another day is another plan
    expect(useDraftChoice.getState()).toMatchObject({ date: "2023-07-17", plan: null });
  });
});
