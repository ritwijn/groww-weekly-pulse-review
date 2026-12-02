/** Window events that let the playback (LiveWorkflow) and the page around it (PlaybackStage) coordinate. */
export const PLAYBACK_END_EVENT = "pulse:playback-end";
/** A run (real or played back) started on this page; buttons that start runs stay disabled until it ends. */
export const RUN_BUSY_EVENT = "pulse:run-busy";
/** The run on this page finished, or the page with it was left. */
export const RUN_IDLE_EVENT = "pulse:run-idle";
/** Playback reached the human approval gate and is waiting. */
export const APPROVAL_GATE_EVENT = "pulse:approval-gate";
/** The visitor approved (or pressed play); playback continues past the gate. */
export const APPROVAL_CONTINUE_EVENT = "pulse:approval-continue";
/** The visitor rejected at the gate: nothing is saved and the run ends there. */
export const APPROVAL_REJECT_EVENT = "pulse:approval-reject";
/** The playback moved to another of the four steps; `detail` is the step index (4 = all done). */
/**
 * Per-tab memory of a visitor's run (keyed by run and play token), so a refresh shows where the run
 * had got to, and a finished run stays finished, instead of starting over.
 */
const memoryKey = (key: string, field: string) => `pulse:play:${key}:${field}`;
export function rememberPlay(
  key: string | undefined,
  field: "pos" | "approved" | "rejected" | "doc",
  value: string,
) {
  if (!key) return;
  try {
    sessionStorage.setItem(memoryKey(key, field), value);
  } catch {
    /* storage unavailable: a refresh simply starts over */
  }
}
export function recallPlay(
  key: string | undefined,
  field: "pos" | "approved" | "rejected" | "doc",
): string | null {
  if (!key) return null;
  try {
    return sessionStorage.getItem(memoryKey(key, field));
  } catch {
    return null;
  }
}
export const PLAYBACK_STEP_EVENT = "pulse:playback-step";
