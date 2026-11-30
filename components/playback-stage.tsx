"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { APPROVAL_GATE_EVENT, PLAYBACK_END_EVENT, PLAYBACK_STEP_EVENT } from "./playback-events";
import { STEP_INTROS, STEP_TITLES, StageBar } from "./week-steps";

/**
 * Shows the workflow first, the approval step when the playback reaches the gate, and the results
 * only once the playback has finished.
 */
export function PlaybackStage({
  workflow,
  approval,
  results,
  timeline,
}: {
  workflow: ReactNode;
  approval?: ReactNode;
  results: ReactNode;
  /** Shown last, once the results are in. */
  timeline?: ReactNode;
}) {
  const [done, setDone] = useState(false);
  const [atGate, setAtGate] = useState(false);
  const [step, setStep] = useState(0);
  const resultsRef = useRef<HTMLDivElement>(null);
  const approvalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onEnd = () => setDone(true);
    const onGate = () => setAtGate(true);
    const onStep = (e: Event) => setStep((e as CustomEvent<number>).detail);
    window.addEventListener(PLAYBACK_END_EVENT, onEnd);
    window.addEventListener(APPROVAL_GATE_EVENT, onGate);
    window.addEventListener(PLAYBACK_STEP_EVENT, onStep);
    return () => {
      window.removeEventListener(PLAYBACK_STEP_EVENT, onStep);
      window.removeEventListener(PLAYBACK_END_EVENT, onEnd);
      window.removeEventListener(APPROVAL_GATE_EVENT, onGate);
    };
  }, []);

  useEffect(() => {
    if (atGate) approvalRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [atGate]);

  useEffect(() => {
    if (done) resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [done]);

  return (
    <div className="space-y-8">
      <div className="sticky top-16 z-30 rounded-2xl bg-white/95 px-5 py-3 shadow-raised ring-1 ring-black/[0.04] backdrop-blur">
        <StageBar
          steps={STEP_TITLES.map((title, i) => ({
            title,
            detail: STEP_INTROS[i],
            state: i < step || (done && step >= 4) ? "done" : i === step ? (i === 3 && atGate ? "waiting" : "active") : "todo",
          }))}
        />
      </div>
      {approval && atGate && (
        <div ref={approvalRef} className="scroll-mt-36 animate-in fade-in slide-in-from-bottom-4 duration-500">
          {approval}
        </div>
      )}
      {workflow}
      {done && (
        <div ref={resultsRef} className="scroll-mt-36 animate-in fade-in slide-in-from-bottom-4 duration-500">
          {results}
        </div>
      )}
      {done && timeline && <div className="animate-in fade-in duration-500">{timeline}</div>}
    </div>
  );
}
