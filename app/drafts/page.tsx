import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Email Drafts" };

export default function Page() {
  return (
    <>
      <PageHeader title="Email Drafts" description="Drafts created by the create_email_draft MCP tool. Drafts only: nothing here is ever sent." />
      <EmptyState title="No drafts yet">A draft is created only after an admin approves it.</EmptyState>
    </>
  );
}
