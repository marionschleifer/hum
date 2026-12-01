import { describe, expect, it } from "bun:test";
import { testCtx } from "../../test/helpers.ts";
import { createProject } from "../projects/projects.ts";
import { completeExternalTask, dropExternalTask, upsertExternalTask } from "./external.ts";

const today = "2026-11-29";

describe("external tasks", () => {
  it("upserts by source and sourceRef, matching themes and projects by name", () => {
    const ctx = testCtx();
    const social = createProject(ctx, { themeId: "code-blossom", name: "Social" });

    const first = upsertExternalTask(
      ctx,
      {
        source: "code-blossom-social",
        sourceRef: "draft:42",
        title: "Approve LinkedIn post on graduate stories",
        theme: "Code Blossom",
        project: "Social",
        deadline: "2026-12-01",
        urgent: true,
        url: "https://social.code-blossom.example/drafts/42",
      },
      today,
    );
    expect(first.created).toBe(true);
    expect(first.task).toMatchObject({
      status: "open",
      themeId: "code-blossom",
      projectId: social.id,
      urgent: true,
      deadline: "2026-12-01",
      url: "https://social.code-blossom.example/drafts/42",
      source: "code-blossom-social",
      sourceRef: "draft:42",
    });

    const second = upsertExternalTask(
      ctx,
      {
        source: "code-blossom-social",
        sourceRef: "draft:42",
        title: "Approve updated LinkedIn post",
        deadline: "2026-12-02",
      },
      today,
    );
    expect(second.created).toBe(false);
    expect(second.task.id).toBe(first.task.id);
    expect(second.task.title).toBe("Approve updated LinkedIn post");
    expect(second.task.deadline).toBe("2026-12-02");
    expect(second.task.themeId).toBe("code-blossom");
    expect(second.task.urgent).toBe(true);
  });

  it("treats the older essential and high priority fields as urgent", () => {
    const ctx = testCtx();
    const upsert = (fields: object) =>
      upsertExternalTask(ctx, { source: "legacy", sourceRef: "1", title: "Legacy", ...fields }, today).task.urgent;
    expect(upsert({ priority: "high" })).toBe(true);
    expect(upsert({})).toBe(true);
    expect(upsert({ priority: "normal", essential: false })).toBe(false);
    expect(upsert({ essential: true })).toBe(true);
    expect(upsert({ urgent: false, essential: true })).toBe(false);
  });

  it("sends tasks with an unknown or missing theme to the inbox", () => {
    const ctx = testCtx();
    const result = upsertExternalTask(
      ctx,
      { source: "toppy", sourceRef: "run:1", title: "Easy 45m run", theme: "Nonexistent" },
      today,
    );
    expect(result.task.status).toBe("inbox");
    expect(result.task.themeId).toBeUndefined();
  });

  it("completes and drops idempotently and does not reopen completed tasks unless asked", () => {
    const ctx = testCtx();
    const { task } = upsertExternalTask(
      ctx,
      { source: "code-blossom-social", sourceRef: "draft:99", title: "Review post", theme: "code-blossom" },
      today,
    );
    const done = completeExternalTask(ctx, "code-blossom-social", "draft:99", today);
    expect(done.status).toBe("done");
    expect(completeExternalTask(ctx, "code-blossom-social", "draft:99", today).status).toBe("done");

    const resynced = upsertExternalTask(
      ctx,
      { source: "code-blossom-social", sourceRef: "draft:99", title: "Review post (updated)" },
      today,
    );
    expect(resynced.task.id).toBe(task.id);
    expect(resynced.task.status).toBe("done");

    const reopened = upsertExternalTask(
      ctx,
      { source: "code-blossom-social", sourceRef: "draft:99", title: "Review post again", reopen: true },
      today,
    );
    expect(reopened.task.status).toBe("open");
    expect(reopened.task.title).toBe("Review post again");

    const dropped = dropExternalTask(ctx, "code-blossom-social", "draft:99");
    expect(dropped.status).toBe("dropped");
    expect(dropExternalTask(ctx, "code-blossom-social", "draft:99").status).toBe("dropped");
  });
});
