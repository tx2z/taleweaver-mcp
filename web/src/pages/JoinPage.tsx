import { useEffect, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/8bit/card";
import { joinCampaign, signInAnonymously, type User } from "@/lib/data";
import { navigate } from "@/lib/router";

/** Opened from an invite link (`/join#<token>`): signs the player in anonymously, joins and goes to the campaign. */
export function JoinPage({ user }: { user: User | null }) {
  const [token] = useState(takeToken);
  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle className="text-xl">Join a campaign</CardTitle>
        <CardDescription>You were invited to play.</CardDescription>
      </CardHeader>
      <CardContent>
        {user !== null && !user.anonymous && (
          <p>
            You are signed in as the owner in this browser. Open the invite link
            in another browser or device.
          </p>
        )}
        {user === null && <AnonymousSignIn />}
        {user?.anonymous === true && <Joining token={token} />}
      </CardContent>
    </Card>
  );
}

/** The token in the URL fragment; the URL is reset to `/join` at once so the token does not stay in the address bar. */
function takeToken(): string {
  const token = window.location.hash.slice(1);
  navigate("/join", { replace: true });
  return token;
}

function AnonymousSignIn() {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    signInAnonymously().catch(() => {
      setFailed(true);
    });
  }, []);
  return failed ? (
    <p role="alert">Signing in did not work. Reload the page to try again.</p>
  ) : (
    <p>Signing in...</p>
  );
}

function Joining({ token }: { token: string }) {
  const [problem, setProblem] = useState<"invalid" | "failed" | undefined>(
    token === "" ? "invalid" : undefined,
  );
  useEffect(() => {
    if (token === "") return undefined;
    let current = true;
    joinCampaign(token)
      .then((campaignId) => {
        if (!current) return;
        if (campaignId === undefined) setProblem("invalid");
        else
          navigate(`/play/${encodeURIComponent(campaignId)}`, {
            replace: true,
          });
      })
      .catch(() => {
        if (current) setProblem("failed");
      });
    return () => {
      current = false;
    };
  }, [token]);
  if (problem === "invalid")
    return (
      <p role="alert">
        This invite is not valid or has expired. Ask for a new one.
      </p>
    );
  if (problem === "failed")
    return (
      <p role="alert">Joining did not work. Reload the page to try again.</p>
    );
  return <p>Joining...</p>;
}
