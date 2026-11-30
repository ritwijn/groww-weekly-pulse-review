"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Fired by LiveWorkflow when a playback reaches the last recorded event. */
export const PLAYBACK_END_EVENT = "pulse:playback-end";

/** Shows the workflow first and reveals the results only once the playback has finished. */
export function PlaybackStage({ workflow, results }: { workflow: ReactNode; results: ReactNode }) {
  const [done, setDone] = useState(false);
  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onEnd = () => setDone(true);
    window.addEventListener(PLAYBACK_END_EVENT, onEnd);
    return () => window.removeEventListener(PLAYBACK_END_EVENT, onEnd);
  }, []);

  useEffect(() => {
    if (done) resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [done]);

  return (
    <div className="space-y-8">
      {workflow}
      {done && (
        <div ref={resultsRef} className="scroll-mt-28 animate-in fade-in slide-in-from-bottom-4 duration-500">
          {results}
        </div>
      )}
    </div>
  );
}
