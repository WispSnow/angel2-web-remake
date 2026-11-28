export type ContextRunState = "running" | "suspended";

interface SuspendableContext {
  readonly state: AudioContextState | string;
  resume(): Promise<void>;
  suspend(): Promise<void>;
}

interface InFlightChange {
  readonly kind: ContextRunState;
  /** Settles (never rejects) once the call has; `inFlight` is already cleared by then. */
  readonly settled: Promise<void>;
}

/**
 * 宿主暫停（`P`、寶石選單、錄製模式的準備門）讓每個 AudioContext 跟著停、跟著走。這裡把
 * 同一個上下文的 `suspend()`／`resume()` 排成一列：上一個呼叫還沒結束時，新的請求只記下
 * 目標，等它結束再補一次，最後一定落在最新的目標上。
 *
 * 不能直接連呼：Chrome 在 `resume()` 還沒完成時收到 `suspend()`，會當作「本來就停著」立刻
 * 兌現；接著 `resume()` 完成，`state` 變成 `running`，可是音訊時鐘再也不走，之後的
 * `resume()` 看到 `running` 也都不做事，這個上下文從此無聲。錄製模式的 `open=` 交接準備門
 * 時在同一個工作裡先恢復再暫停，音樂、音效、語音三個上下文全中（2026-11-28 實測：關掉
 * 選單後 `state` 是 `running`，`currentTime` 不動）。
 *
 * 例外：兩個 `resume()` 可以重疊。使用者手勢裡的 `resume()` 必須當場送到上下文——瀏覽器
 * 未允許出聲時，前一個 `resume()` 會一直等，排在它後面就永遠送不出去。
 */
export class ContextSuspension {
  private wanted: ContextRunState = "running";
  private inFlight?: InFlightChange;

  constructor(private readonly context: SuspendableContext) {}

  /**
   * 要求上下文進入某個狀態。最新的請求生效後兌現；實際送出的那次呼叫失敗時拒絕，
   * 讓呼叫端照舊記錄錯誤。
   */
  request(state: ContextRunState): Promise<void> {
    this.wanted = state;
    const inFlight = this.inFlight;
    if (inFlight && !(state === "running" && inFlight.kind === "running")) {
      return inFlight.settled.then(() => this.follow(inFlight.kind));
    }
    return this.issue(state);
  }

  private issue(kind: ContextRunState): Promise<void> {
    const call = kind === "running" ? this.context.resume() : this.context.suspend();
    const finish = () => {
      if (this.inFlight === change) this.inFlight = undefined;
    };
    // `finish` is attached before `follow`, so the follow-up already sees the call as done.
    const change: InFlightChange = { kind, settled: call.then(finish, finish) };
    this.inFlight = change;
    return call.then(() => this.follow(kind));
  }

  /**
   * 一次 `done` 呼叫結束之後：期間目標改了就補送最新的目標。只看目標、不看 `state`，
   * 否則兌現了卻沒切換狀態的瀏覽器會讓這裡一直重送。
   */
  private follow(done: ContextRunState): Promise<void> {
    const inFlight = this.inFlight;
    if (inFlight) return inFlight.settled.then(() => this.follow(inFlight.kind));
    if (this.wanted === done || this.context.state === "closed") return Promise.resolve();
    return this.issue(this.wanted);
  }
}
