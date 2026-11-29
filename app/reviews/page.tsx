import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Reviews" };

export default function Page() {
  return (
    <>
      <PageHeader title="Reviews" description="Public Groww reviews from the Play Store and App Store, with personal details removed." />
      <EmptyState title="No reviews yet">Reviews are collected weekly. The initial dataset and all scraped reviews will be downloadable as CSV here.</EmptyState>
    </>
  );
}
