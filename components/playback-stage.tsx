"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { APPROVAL_GATE_EVENT, PLAYBACK_END_EVENT } from "./playback-events";

/**
 * Shows the workflow first, the approval step when the playback reaches the gate, and the results
 * only once the playback has finished.
 */
export function PlaybackStage({ workflow, approval, results }: { workflow: ReactNode; approval?: ReactNode; results: ReactNode }) {
  const [done, setDone] = useState(false);
  const [atGate, setAtGate] = useState(false);
  const resultsRef = useRef<HTMLDivElement>(null);
  const approvalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onEnd = () => setDone(true);
    const onGate = () => setAtGate(true);
    window.addEventListener(PLAYBACK_END_EVENT, onEnd);
    window.addEventListener(APPROVAL_GATE_EVENT, onGate);
    return () => {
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
      {approval && atGate && (
        <div ref={approvalRef} className="scroll-mt-28 animate-in fade-in slide-in-from-bottom-4 duration-500">
          {approval}
        </div>
      )}
      {workflow}
      {done && (
        <div ref={resultsRef} className="scroll-mt-28 animate-in fade-in slide-in-from-bottom-4 duration-500">
          {results}
        </div>
      )}
    </div>
  );
}
