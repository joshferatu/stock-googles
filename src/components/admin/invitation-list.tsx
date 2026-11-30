"use client";

import { Check, Copy, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { InvitationStatus } from "@/lib/auth/invitations";
import type { InvitationView } from "@/lib/auth/types";
import { formatTimestamp } from "@/lib/format";
import { toast } from "@/lib/toast-store";
import { cn } from "@/lib/utils";

const STATUS_TONE: Record<InvitationStatus, "up" | "accent" | "neutral"> = {
  active: "up",
  expired: "neutral",
  consumed: "accent",
};

function registerUrl(token: string): string {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}/register?token=${encodeURIComponent(token)}`;
}

export function InvitationList({ invitations }: { invitations: InvitationView[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const request = async (method: "POST" | "PATCH" | "DELETE", path: string) => {
    const response = await fetch(path, { method });
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    if (!response.ok) throw new Error(body?.error ?? "Request failed.");
  };

  const create = async () => {
    if (busyId) return;
    setBusyId("create");
    setError(null);
    try {
      await request("POST", "/api/admin/invitations");
      router.refresh();
      toast("Invitation created", "success");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the invitation.");
    } finally {
      setBusyId(null);
    }
  };

  const reactivate = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    setError(null);
    try {
      await request("PATCH", `/api/admin/invitations/${id}`);
      router.refresh();
      toast("Invitation reactivated", "success");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not reactivate the invitation.");
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (id: string) => {
    if (busyId) return;
    if (!window.confirm("Remove this invitation? The link stops working immediately.")) return;
    setBusyId(id);
    setError(null);
    try {
      await request("DELETE", `/api/admin/invitations/${id}`);
      router.refresh();
      toast("Invitation removed", "success");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove the invitation.");
    } finally {
      setBusyId(null);
    }
  };

  const copy = async (invitation: InvitationView) => {
    try {
      await navigator.clipboard.writeText(registerUrl(invitation.token));
      setCopiedId(invitation.id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      toast("Could not copy the link", "error");
    }
  };

  return (
    <section className="rounded-2xl border border-border bg-surface/70 shadow-xl backdrop-blur">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h2 className="text-sm font-medium">All invitations</h2>
        <Button size="sm" onClick={() => void create()} loading={busyId === "create"}>
          <Plus className="size-3.5" />
          New invitation
        </Button>
      </header>

      {error ? (
        <p className="mx-4 mt-3 rounded-lg border border-down/25 bg-down/10 px-3 py-2 text-[11px] text-down">
          {error}
        </p>
      ) : null}

      {invitations.length === 0 ? (
        <p className="px-4 py-10 text-center text-[11px] text-muted">
          No invitations yet. Create one to invite someone.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-[11px]">
            <thead className="text-[10px] uppercase tracking-[0.12em] text-muted">
              <tr className="border-b border-border">
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium">Created by</th>
                <th className="px-4 py-2 font-medium">Created</th>
                <th className="px-4 py-2 font-medium">Expires</th>
                <th className="px-4 py-2 font-medium">Consumed by</th>
                <th className="px-4 py-2 font-medium">Link</th>
                <th className="px-4 py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {invitations.map((invitation) => {
                const consumed = invitation.status === "consumed";
                return (
                  <tr
                    key={invitation.id}
                    className={cn(
                      "border-b border-border/60 last:border-0",
                      consumed && "text-muted",
                    )}
                  >
                    <td className="px-4 py-3">
                      <Badge tone={STATUS_TONE[invitation.status]}>{invitation.status}</Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-[10px]">{invitation.createdBy}</td>
                    <td className="px-4 py-3">{formatTimestamp(invitation.createdAt)}</td>
                    <td className="px-4 py-3">
                      {invitation.expiresAt ? formatTimestamp(invitation.expiresAt) : "—"}
                    </td>
                    <td className="px-4 py-3">
                      {consumed ? (
                        <span className="font-mono text-[10px]">
                          {invitation.consumedBy ?? "—"}
                          <span className="mt-0.5 block text-muted">
                            {formatTimestamp(invitation.consumedAt)}
                          </span>
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10px]">
                          {invitation.token.slice(0, 8)}…
                        </code>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Copy invitation link"
                          disabled={consumed}
                          onClick={() => void copy(invitation)}
                        >
                          {copiedId === invitation.id ? (
                            <Check className="size-3.5 text-up" />
                          ) : (
                            <Copy className="size-3.5" />
                          )}
                        </Button>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        {invitation.status === "expired" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            loading={busyId === invitation.id}
                            onClick={() => void reactivate(invitation.id)}
                          >
                            <RotateCcw className="size-3.5" />
                            Reactivate
                          </Button>
                        ) : null}
                        {!consumed ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label="Remove invitation"
                            disabled={busyId === invitation.id}
                            onClick={() => void remove(invitation.id)}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
