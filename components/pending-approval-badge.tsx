import { connection } from "next/server";
import { pendingApprovalCount } from "@/lib/queries/runs";

/** Amber count of MCP actions waiting for a decision, shown on the Approval Gate nav item. */
export async function PendingApprovalBadge() {
  await connection();
  const n = await pendingApprovalCount();
  if (n === 0) return null;
  return (
    <span className="rounded-full bg-gate px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
      {n} pending
    </span>
  );
}
