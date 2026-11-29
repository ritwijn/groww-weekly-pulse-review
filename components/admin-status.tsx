import { AdminControl } from "@/components/admin-control";
import { isAdmin } from "@/lib/auth/session";

/** Server component: reads the session and hands a boolean to the client control. */
export async function AdminStatus() {
  return <AdminControl isAdmin={await isAdmin()} />;
}
