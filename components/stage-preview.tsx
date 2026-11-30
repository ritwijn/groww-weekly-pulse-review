"use client";

import { useEffect, useState } from "react";
import { STEP_INTROS, STEP_TITLES, type StepState, StageList } from "./week-steps";

const STEP_MS = 1400;
const HOLD_MS = 1800;

/**
 * The agent-team card on the visitor home, playing a looped preview of a run: each stage
 * works, turns done, and the line fills to the next. Static for reduced-motion users.
 */
export function StagePreview() {
  // 0..3 = that stage is working; 4 = all done (held briefly, then the loop restarts).
  const [at, setAt] = useState(0);
  const [animate, setAnimate] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setAnimate(!media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!animate) return;
    const t = setTimeout(() => setAt((i) => (i >= STEP_TITLES.length ? 0 : i + 1)), at >= STEP_TITLES.length ? HOLD_MS : STEP_MS);
    return () => clearTimeout(t);
  }, [animate, at]);

  const steps = STEP_TITLES.map((title, i) => {
    const state: StepState = !animate ? "todo" : i < at ? "done" : i === at ? (i === 3 ? "waiting" : "active") : "todo";
    return { title, detail: STEP_INTROS[i], state };
  });
  return <StageList steps={steps} />;
}
