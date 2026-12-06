import { Database } from "bun:sqlite";
import { describe, expect, it } from "bun:test";
import { freshTestCtx } from "../../test/helpers.ts";
import { listThemes } from "../themes/themes.ts";
import { migrations } from "./migrations.ts";
import { migrate } from "./open.ts";

describe("migrations", () => {
  it("starts a fresh install with neutral themes and nothing flagged as scheduling only", () => {
    const themes = listThemes(freshTestCtx());
    expect(themes.map((t) => t.name)).toEqual(["Work", "Personal"]);
    expect(themes.some((t) => t.isAccounto)).toBe(false);
  });

  it("preserves existing tasks and themes when migrating older databases", () => {
    const db = databaseAt(7);
    db.exec("INSERT INTO themes (id, name, color, sort_order, is_accounto) VALUES ('accounto', 'Accounto', '#2f6fde', 9, 1)");
    db.exec(
      `INSERT INTO tasks (id, title, theme_id, status, source, created_at, updated_at)
       VALUES ('t1', 'Keep me', 'accounto', 'open', 'manual', '2026-10-17T08:00:00Z', '2026-10-17T08:00:00Z')`,
    );
    migrate(db);
    const ctx = { db, now: () => new Date(), newId: () => "id" };
    expect(listThemes(ctx).filter((t) => t.isAccounto).map((t) => t.name)).toEqual(["Accounto"]);
    const task = db.query<{ title: string; kind: string }, []>("SELECT title, kind FROM tasks WHERE id = 't1'").get();
    expect(task).toEqual({ title: "Keep me", kind: "task" });
  });

  it("turns essential and high priority tasks into urgent ones", () => {
    const db = databaseAt(migrations.length - 2);
    for (const [id, essential, priority] of [["e", 1, "normal"], ["h", 0, "high"], ["n", 0, "normal"], ["l", 0, "low"]] as const) {
      db.query(
        `INSERT INTO tasks (id, title, status, essential, priority, source, created_at, updated_at)
         VALUES (?, ?, 'open', ?, ?, 'manual', '2026-10-17T08:00:00Z', '2026-10-17T08:00:00Z')`,
      ).run(id, id, essential, priority);
    }
    migrate(db);
    const urgent = db.query<{ id: string }, []>("SELECT id FROM tasks WHERE urgent = 1 ORDER BY id").all();
    expect(urgent.map((row) => row.id)).toEqual(["e", "h"]);
  });

  it("removes the Learning and Exercise themes, archiving one that still has tasks", () => {
    const db = databaseAt(migrations.length - 1);
    db.exec(
      `INSERT INTO tasks (id, title, theme_id, status, source, created_at, updated_at)
       VALUES ('run', 'Run', 'exercise', 'open', 'manual', '2026-10-17T08:00:00Z', '2026-10-17T08:00:00Z')`,
    );
    migrate(db);
    const ctx = { db, now: () => new Date(), newId: () => "id" };
    expect(listThemes(ctx).map((t) => t.name)).toEqual(["Work", "Personal"]);
    const all = listThemes(ctx, { includeArchived: true });
    expect(all.map((t) => [t.name, Boolean(t.archivedAt)])).toEqual([["Work", false], ["Personal", false], ["Exercise", true]]);
  });
});

function databaseAt(version: number): Database {
  const db = new Database(":memory:", { strict: true });
  db.exec("CREATE TABLE schema_version (version INTEGER NOT NULL)");
  for (const sql of migrations.slice(0, version)) db.exec(sql);
  db.query("INSERT INTO schema_version (version) VALUES (?)").run(version);
  return db;
}
