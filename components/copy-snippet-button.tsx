"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function CopySnippetButton({ text }: { text: string }) {
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        toast.success("Support snippet copied");
      }}
    >
      Copy support snippet
    </Button>
  );
}
