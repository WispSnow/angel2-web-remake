import { describe, expect, test } from "vitest";
import { ContextSuspension } from "../../src/game/audio-context-suspension";

/**
 * An AudioContext whose resume()/suspend() settle only when the test says so, with
 * Chrome's quirk built in: a suspend() that arrives while a resume() is still pending
 * resolves at once as a no-op, and the resume then leaves the context "running" with a
 * clock that never moves.
 */
class ChromeLikeContext {
  state: AudioContextState = "suspended";
  frozen = false;
  readonly calls: string[] = [];
  private pendingResumes: { resolve: () => void; reject: (error: unknown) => void }[] = [];
  private pendingSuspend?: { resolve: () => void; reject: (error: unknown) => void };

  resume(): Promise<void> {
    this.calls.push("resume");
    return new Promise((resolve, reject) => {
      this.pendingResumes.push({ resolve, reject });
    });
  }

  suspend(): Promise<void> {
    this.calls.push("suspend");
    if (this.pendingResumes.length > 0 && this.state === "suspended") {
      this.frozen = true;
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      this.pendingSuspend = { resolve, reject };
    });
  }

  finishResume(): void {
    this.state = "running";
    for (const { resolve } of this.pendingResumes.splice(0)) resolve();
  }

  failResume(error: unknown): void {
    for (const { reject } of this.pendingResumes.splice(0)) reject(error);
  }

  finishSuspend(): void {
    this.state = "suspended";
    this.pendingSuspend?.resolve();
    this.pendingSuspend = undefined;
  }

  close(): void {
    this.state = "closed";
    this.failResume(new DOMException("AudioContext is closed.", "InvalidStateError"));
  }
}

const flush = async () => {
  for (let index = 0; index < 10; index += 1) await Promise.resolve();
};

describe("ContextSuspension", () => {
  test("a pause asked while a resume is pending waits for it instead of freezing the context", async () => {
    // The capture `open=` hand-off: the readiness hold releases and the host menu pauses
    // again in the same task.
    const context = new ChromeLikeContext();
    const suspension = new ContextSuspension(context);
    const resumed = suspension.request("running");
    const paused = suspension.request("suspended");
    expect(context.calls).toEqual(["resume"]);

    context.finishResume();
    await flush();
    expect(context.calls).toEqual(["resume", "suspend"]);
    context.finishSuspend();
    await Promise.all([resumed, paused]);
    expect(context.state).toBe("suspended");
    expect(context.frozen).toBe(false);

    // Closing the menu afterwards really resumes.
    const reopened = suspension.request("running");
    context.finishResume();
    await reopened;
    expect(context.calls).toEqual(["resume", "suspend", "resume"]);
    expect(context.state).toBe("running");
  });

  test("the latest request wins: a pause undone before the resume settles sends no suspend", async () => {
    const context = new ChromeLikeContext();
    const suspension = new ContextSuspension(context);
    void suspension.request("running");
    void suspension.request("suspended");
    const last = suspension.request("running");
    context.finishResume();
    await last;
    await flush();
    expect(context.calls).toEqual(["resume", "resume"]);
    expect(context.state).toBe("running");
  });

  test("a resume from a user gesture reaches the context at once, even behind a blocked resume", () => {
    // Without a gesture Chrome leaves the first resume() pending; the gesture's own resume()
    // must not queue behind it.
    const context = new ChromeLikeContext();
    const suspension = new ContextSuspension(context);
    void suspension.request("running");
    void suspension.request("running");
    expect(context.calls).toEqual(["resume", "resume"]);
  });

  test("a pause waits for a pending suspend and asks nothing more", async () => {
    const context = new ChromeLikeContext();
    context.state = "running";
    const suspension = new ContextSuspension(context);
    const first = suspension.request("suspended");
    const second = suspension.request("suspended");
    context.finishSuspend();
    await Promise.all([first, second]);
    expect(context.calls).toEqual(["suspend"]);
  });

  test("a failed call rejects for its caller and later requests still go through", async () => {
    const context = new ChromeLikeContext();
    const suspension = new ContextSuspension(context);
    const resumed = suspension.request("running");
    context.failResume(new Error("not allowed"));
    await expect(resumed).rejects.toThrow("not allowed");

    context.state = "running";
    const paused = suspension.request("suspended");
    expect(context.calls).toEqual(["resume", "suspend"]);
    context.finishSuspend();
    await paused;
    expect(context.state).toBe("suspended");
  });

  test("a context closed under a pending resume gets no follow-up suspend", async () => {
    const context = new ChromeLikeContext();
    const suspension = new ContextSuspension(context);
    const resumed = suspension.request("running");
    const paused = suspension.request("suspended");
    context.close();
    await expect(resumed).rejects.toThrow("closed");
    await paused;
    expect(context.calls).toEqual(["resume"]);
  });
});
