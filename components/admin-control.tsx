"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Login/logout control. `isAdmin` only changes what's displayed; every
 * mutating API route re-checks the session on the server.
 */
export function AdminControl({ isAdmin }: { isAdmin: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? "Login failed");
        return;
      }
      setPasscode("");
      setOpen(false);
      toast.success("Signed in as admin");
      router.refresh();
    });
  }

  function logout() {
    startTransition(async () => {
      await fetch("/api/auth", { method: "DELETE" });
      toast("Signed out");
      router.refresh();
    });
  }

  if (isAdmin) {
    return (
      <div className="flex items-center gap-2">
        <Badge>Admin</Badge>
        <Button variant="ghost" size="sm" onClick={logout} disabled={pending}>
          Sign out
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Badge variant="outline">Read-only view</Badge>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger render={<Button variant="outline" size="sm" />}>Admin login</DialogTrigger>
        <DialogContent>
          <form onSubmit={login} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Admin login</DialogTitle>
              <DialogDescription>
                Admins can start runs, upload reviews, and approve MCP actions. Everyone else can view
                everything.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor="passcode">Passcode</Label>
              <Input
                id="passcode"
                type="password"
                autoComplete="current-password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "passcode-error" : undefined}
                required
              />
              {error && (
                <p id="passcode-error" role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="submit" disabled={pending || passcode.length === 0}>
                {pending ? "Signing in…" : "Sign in"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
