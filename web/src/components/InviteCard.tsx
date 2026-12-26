import { useState } from "react";
import { QrCode } from "@/components/QrCode";
import { Button } from "@/components/ui/8bit/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/8bit/card";
import { createInvite, revokeInvite, type InviteCreated } from "@/lib/data";
import { formatDateTime } from "@/lib/format";
import { useInvites, useMemberCount } from "@/lib/hooks";

/**
 * The owner's invitation to the campaign: one link and QR for the whole group. The link is shown only for the invite
 * created in this session, because the server keeps just a hash of the token.
 */
export function InviteCard({ campaignId }: { campaignId: string }) {
  const invites = useInvites(campaignId);
  const members = useMemberCount(campaignId);
  const [created, setCreated] = useState<InviteCreated | undefined>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    try {
      await action();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const onCreate = () =>
    run(async () => {
      setCreated(await createInvite(campaignId));
    });
  const onRevoke = () =>
    run(async () => {
      await revokeInvite(campaignId);
      setCreated(undefined);
    });

  if (invites.status === "loading" || members.status === "loading")
    return <p>Loading the invite...</p>;
  if (invites.status === "error" || members.status === "error") {
    return <p role="alert">The invite could not be loaded.</p>;
  }
  const [current] = invites.value;
  const link =
    created !== undefined && created.id === current?.id
      ? `${window.location.origin}/join#${created.token}`
      : undefined;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-[0.7em]">Invite players</CardTitle>
        <CardDescription>
          One link and QR for the whole group. It works for 24 hours.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {current === undefined ? (
          <p>No invite yet.</p>
        ) : (
          <p>Expires on {formatDateTime(current.expiresAt)}.</p>
        )}
        <p>
          {members.value} {members.value === 1 ? "player has" : "players have"}{" "}
          joined. A new link keeps everyone; Close for everyone signs every
          phone out.
        </p>
        {link !== undefined && (
          <>
            <input
              readOnly
              aria-label="Invite link"
              value={link}
              className="w-full border-2 border-foreground bg-background p-2"
            />
            <div>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  navigator.clipboard.writeText(link).catch(() => {
                    setFailed(true);
                  });
                }}
              >
                Copy link
              </Button>
            </div>
            <QrCode text={link} />
          </>
        )}
        {current !== undefined && link === undefined && (
          <p>
            The link is shown only when the invite is created: make a new link
            to show it again.
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => void onCreate()}
          >
            {current === undefined ? "Create invite" : "New link"}
          </Button>
          {(current !== undefined || members.value > 0) && (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={busy}
              onClick={() => void onRevoke()}
            >
              Close for everyone
            </Button>
          )}
        </div>
        {failed && <p role="alert">That did not work. Try again.</p>}
      </CardContent>
    </Card>
  );
}
