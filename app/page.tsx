import Link from "next/link";
import { Suspense } from "react";
import { DataSummary, DataSummaryFallback } from "@/components/data-summary";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { appConfig } from "@/config/app";

export default function DashboardPage() {
  return (
    <>
      <PageHeader
        title="Dashboard"
        description="The latest weekly product pulse and fee explainer, produced by a team of AI agents from Groww's public app reviews."
      />

      <div className="-mt-4 mb-8">
        <Suspense fallback={<DataSummaryFallback />}>
          <DataSummary />
        </Suspense>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Schedule</CardDescription>
            <CardTitle>{appConfig.schedule.label}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Vercel may start the run any time within that hour.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Latest run</CardDescription>
            <CardTitle>None yet</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Runs will appear on the <Link className="underline" href="/runs">Runs</Link> page.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Sources</CardDescription>
            <CardTitle>Play Store + App Store</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Rolling window of the last {appConfig.analysis.windowWeeks} weeks.{" "}
            <Link className="underline" href="/reviews">
              Browse or download
            </Link>
            .
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="latest-pulse" className="mt-10">
        <h2 id="latest-pulse" className="mb-4 font-heading text-lg font-semibold">
          Latest weekly pulse
        </h2>
        <EmptyState title="No pulse yet">
          The first pulse appears after the first run. See{" "}
          <Link className="underline" href="/about">
            How it works
          </Link>
          .
        </EmptyState>
      </section>
    </>
  );
}
