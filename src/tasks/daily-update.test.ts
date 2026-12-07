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
