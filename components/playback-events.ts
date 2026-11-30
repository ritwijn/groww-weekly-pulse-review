/** Window events that let the playback (LiveWorkflow) and the page around it (PlaybackStage) coordinate. */
export const PLAYBACK_END_EVENT = "pulse:playback-end";
/** Playback reached the human approval gate and is waiting. */
export const APPROVAL_GATE_EVENT = "pulse:approval-gate";
/** The visitor approved (or pressed play); playback continues past the gate. */
export const APPROVAL_CONTINUE_EVENT = "pulse:approval-continue";
/** The playback moved to another of the four steps; `detail` is the step index (4 = all done). */
export const PLAYBACK_STEP_EVENT = "pulse:playback-step";
