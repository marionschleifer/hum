import { describe, expect, it } from "bun:test";
import { captureRequest, createStructureCapture } from "./claude.ts";
import type { CaptureContext } from "./types.ts";
import { createTranscribe } from "./whisper.ts";

const context: CaptureContext = {
  today: "2026-10-17",
  weekday: "Saturday",
  themes: [
    { name: "Accounto", isAccounto: true },
    { name: "Personal", isAccounto: false },
  ],
  projects: [{ name: "Flat", theme: "Personal" }],
};

function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { fn, calls };
}

describe("createStructureCapture", () => {
  it("sends a structured-output request and returns the tasks", async () => {
    const tasks = [{ title: "Call landlord", theme: "Personal", confident: true, subtasks: [] }];
    const { fn, calls } = fakeFetch(200, {
      stop_reason: "end_turn",
      content: [{ type: "thinking", thinking: "" }, { type: "text", text: JSON.stringify({ tasks }) }],
    });
    const structure = createStructureCapture({ apiKey: "test-key", model: "claude-sonnet-5-5", fetch: fn });
    expect(await structure("call the landlord", context)).toEqual(tasks);

    const call = calls[0]!;
    expect(call.url).toBe("https://api.anthropic.com/v1/messages");
    const headers = call.init.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("test-key");
    expect(headers["anthropic-version"]).toBe("2023-06-01");
    const body = JSON.parse(String(call.init.body));
    expect(body.model).toBe("claude-sonnet-5-5");
    expect(body.fallbacks).toBe("default");
    expect(body.output_config.format.type).toBe("json_schema");
    expect(body.output_config.format.schema.properties.tasks.items.properties.theme.enum).toEqual(["Accounto", "Personal"]);
    expect(body.messages[0].content).toContain("<note>\ncall the landlord\n</note>");
    expect(body.messages[0].content).toContain("Today is Saturday, 2026-10-17.");
    expect(body.messages[0].content).toContain("Upcoming days: Sunday 2026-10-18, Monday 2026-10-19,");
    expect(body.messages[0].content).toContain("Saturday 2026-10-31\n");
    expect(body.thinking).toBeUndefined();
  });

  it("throws on API errors, refusals and truncation", async () => {
    const make = (status: number, body: unknown) =>
      createStructureCapture({ apiKey: "k", model: "m", fetch: fakeFetch(status, body).fn });
    await expect(make(500, { error: { message: "overloaded" } })("x", context)).rejects.toThrow("Claude API 500: overloaded");
    await expect(make(200, { stop_reason: "refusal", content: [] })("x", context)).rejects.toThrow("declined");
    await expect(make(200, { stop_reason: "max_tokens", content: [] })("x", context)).rejects.toThrow("ran out of tokens");
    await expect(make(200, { stop_reason: "end_turn", content: [] })("x", context)).rejects.toThrow("no structured output");
  });
});

describe("the owner and the scheduling-only theme in prompts", () => {
  const personalOnly: CaptureContext = { ...context, themes: [{ name: "Personal", isAccounto: false }] };
  const sent = (request: { system: string; messages: { content: string }[] }) => request.system + request.messages[0]!.content;

  it("names the owner when one is configured", () => {
    const request = captureRequest("m", "x", personalOnly, "Ada");
    expect(request.system).toContain("Ada");
    expect(request.system).not.toContain("Marion");
  });

  it("speaks of the user when no owner is configured", () => {
    const request = captureRequest("m", "x", personalOnly);
    expect(request.system).toContain("the user");
    expect(request.system).not.toContain("Marion");
  });

  it("never mentions Accounto, or any one person's themes, to an install without an Accounto theme", () => {
    const request = captureRequest("m", "x", personalOnly, "Ada");
    expect(sent(request)).not.toContain("Accounto");
    expect(sent(request)).not.toContain("hvnly");
  });

  it("keeps the scheduling-only rules where an Accounto theme is involved", () => {
    const capture = captureRequest("m", "x", context, "Marion");
    expect(capture.system).toContain("Accounto tasks are stored for scheduling only");
    expect(capture.messages[0]!.content).toContain('Accounto theme(s): ["Accounto"]');
  });
});

describe("createTranscribe", () => {
  it("posts the audio to Whisper and returns the text", async () => {
    const { fn, calls } = fakeFetch(200, { text: " buy milk " });
    const transcribe = createTranscribe({ apiKey: "openai-key", model: "whisper-1", fetch: fn });
    expect(await transcribe(new Blob(["abc"], { type: "audio/mp4" }))).toBe("buy milk");
    const call = calls[0]!;
    expect(call.url).toBe("https://api.openai.com/v1/audio/transcriptions");
    expect((call.init.headers as Record<string, string>).authorization).toBe("Bearer openai-key");
    const form = call.init.body as FormData;
    expect(form.get("model")).toBe("whisper-1");
    expect((form.get("file") as File).name).toBe("audio.m4a");
  });

  it("throws on errors", async () => {
    const transcribe = createTranscribe({ apiKey: "k", model: "whisper-1", fetch: fakeFetch(401, { error: { message: "bad key" } }).fn });
    await expect(transcribe(new Blob(["abc"]))).rejects.toThrow("Whisper 401: bad key");
  });
});
