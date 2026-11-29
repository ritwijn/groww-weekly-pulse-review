import { RunNowButton } from "@/components/run-now-button";
import { isAdmin } from "@/lib/auth/session";

export async function AdminRunNow() {
  return <RunNowButton isAdmin={await isAdmin()} />;
}
