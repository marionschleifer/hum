import { describe, expect, it } from "bun:test";
import { dailyUpdateText, dailyUpdateThemes, type DailyUpdateTask } from "./daily-update.ts";

const themes = [
  { id: "code-blossom", name: "Code Blossom" },
  { id: "hvnly", name: "hvnly" },
  { id: "personal", name: "Personal" },
];

function task(id: string, title: string, overrides: Partial<DailyUpdateTask> = {}): DailyUpdateTask {
  return { id, title, themeId: "hvnly", ...overrides };
}

describe("dailyUpdateText", () => {
  it("lists tasks of one theme as plain bullets", () => {
    expect(dailyUpdateText([task("a", "Review PR"), task("b", "Ship release")], themes)).toBe("• Review PR\n• Ship release");
  });

  it("groups tasks under theme names in theme order when there are several", () => {
    const tasks = [
      task("a", "Review PR"),
      task("b", "Call Anna", { themeId: "personal" }),
      task("c", "Plan workshop", { themeId: "code-blossom" }),
      task("d", "Sort receipts", { themeId: undefined }),
    ];
    expect(dailyUpdateText(tasks, themes)).toBe(
      "Code Blossom\n• Plan workshop\n\nhvnly\n• Review PR\n\nPersonal\n• Call Anna\n\nOther\n• Sort receipts",
    );
  });

  it("only shows the chosen theme", () => {
    const tasks = [task("a", "Review PR"), task("b", "Call Anna", { themeId: "personal" })];
    expect(dailyUpdateText(tasks, themes, "personal")).toBe("• Call Anna");
  });

  it("nests subtasks under their parent, and names the parent of a lone subtask", () => {
    const tasks = [
      task("p", "Launch site"),
      task("s", "Fix footer", { parentId: "p" }),
      task("x", "Write tests", { parentId: "q", parentTitle: "Refactor auth" }),
    ];
    expect(dailyUpdateText(tasks, themes)).toBe("• Launch site\n    ◦ Fix footer\n• Refactor auth: Write tests");
  });

  it("drops a leading bracket tag from titles", () => {
    const tasks = [
      task("a", "[Refugees] Follow up with UNHCR"),
      task("p", "[Full-Stack] Prepare demo day"),
      task("s", "[Full-Stack] Book room", { parentId: "p" }),
      task("x", "Send slides", { parentId: "q", parentTitle: "[Women in Business] Workshop" }),
      task("y", "Keep [draft] in the middle"),
    ];
    expect(dailyUpdateText(tasks, themes)).toBe(
      "• Follow up with UNHCR\n• Prepare demo day\n    ◦ Book room\n• Workshop: Send slides\n• Keep [draft] in the middle",
    );
  });

  it("collapses summarized tasks into one line where the first of them was done", () => {
    const tasks = [
      task("a", "Answer question on Instagram", { summary: "Social media" }),
      task("b", "Review PR"),
      task("c", "Approve reel", { summary: "Social media" }),
    ];
    expect(dailyUpdateText(tasks, themes)).toBe("• Social media\n• Review PR");
  });

  it("is empty when nothing was done", () => {
    expect(dailyUpdateText([], themes)).toBe("");
  });
});

describe("dailyUpdateThemes", () => {
  it("returns the themes that have done tasks, in theme order", () => {
    const tasks = [task("a", "Call Anna", { themeId: "personal" }), task("b", "Plan", { themeId: "code-blossom" })];
    expect(dailyUpdateThemes(tasks, themes).map((t) => t.name)).toEqual(["Code Blossom", "Personal"]);
  });
});
