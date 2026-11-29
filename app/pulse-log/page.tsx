import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Pulse Log" };

export default function Page() {
  return (
    <>
      <PageHeader title="Pulse Log" description="The doc that the append_to_doc MCP tool writes to. One entry per approved week; entries are never edited or deleted." />
      <EmptyState title="No entries yet">An entry is appended only after an admin approves it.</EmptyState>
    </>
  );
}
