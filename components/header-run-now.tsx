import { RunNowButton } from "@/components/run-now-button";
import { isAdmin } from "@/lib/auth/session";

/** Run Now in the header: shown to admins only; visitors see the read-only badge instead. */
export async function HeaderRunNow() {
  if (!(await isAdmin())) return null;
  return <RunNowButton isAdmin compact />;
}
