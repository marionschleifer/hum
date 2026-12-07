import { describe, expect, it } from "bun:test";
import { readConfig } from "./config.ts";

describe("readConfig", () => {
  it("reads the owner's name for prompts and passkeys", () => {
    expect(readConfig({ HUM_OWNER_NAME: " Ada " }).ownerName).toBe("Ada");
  });

  it("reads the theme the daily update is limited to", () => {
    expect(readConfig({ HUM_DAILY_UPDATE_THEME: " Code Blossom " }).dailyUpdateTheme).toBe("Code Blossom");
    expect(readConfig({}).dailyUpdateTheme).toBeUndefined();
  });

  it("reads which task sources the daily update summarizes as one line", () => {
    expect(readConfig({ HUM_DAILY_UPDATE_SUMMARIES: " code-blossom-social = Social media , mail=Email,broken" }).dailyUpdateSummaries).toEqual({
      "code-blossom-social": "Social media",
      mail: "Email",
    });
    expect(readConfig({}).dailyUpdateSummaries).toEqual({});
  });

  it("leaves the owner unnamed when the variable is empty or missing", () => {
    expect(readConfig({}).ownerName).toBeUndefined();
    expect(readConfig({ HUM_OWNER_NAME: " " }).ownerName).toBeUndefined();
  });
});
