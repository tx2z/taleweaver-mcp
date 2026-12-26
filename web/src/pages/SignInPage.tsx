import { useState } from "react";
import { Button } from "@/components/ui/8bit/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/8bit/card";
import { signInWithGoogle } from "@/lib/data";

export function SignInPage() {
  const [failed, setFailed] = useState(false);
  const onSignIn = () => {
    setFailed(false);
    signInWithGoogle().catch(() => {
      setFailed(true);
    });
  };
  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle className="text-xl">TaleWeaver</CardTitle>
        <CardDescription>
          Your tabletop adventure, narrated by an AI dungeon master.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Button type="button" onClick={onSignIn}>
          Sign in with Google
        </Button>
        {failed && <p role="alert">Sign-in did not complete. Try again.</p>}
      </CardContent>
    </Card>
  );
}
