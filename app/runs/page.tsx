import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Runs" };

export default function Page() {
  return (
    <>
      <PageHeader title="Runs" description="Every weekly and manual run, with its status, the fee issue it found, and its cost." />
      <EmptyState title="No runs yet">Runs start every Monday at 09:00 IST, or when an admin clicks Run now.</EmptyState>
    </>
  );
}
