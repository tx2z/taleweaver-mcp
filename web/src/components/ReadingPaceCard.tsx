import type { ReadingPace } from "@taleweaver/core";
import { useState } from "react";
import { Button } from "@/components/ui/8bit/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/8bit/card";
import { setReadingPace } from "@/lib/data";

const PACES: readonly { value: ReadingPace; label: string }[] = [
  { value: "slow", label: "Slow" },
  { value: "normal", label: "Normal" },
  { value: "fast", label: "Fast" },
];

/** The owner's choice of how fast the shared screens show the game; `pace` is the one stored. */
export function ReadingPaceCard({
  campaignId,
  pace,
}: {
  campaignId: string;
  pace: ReadingPace;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const choose = (value: ReadingPace) => {
    setBusy(true);
    setFailed(false);
    setReadingPace(campaignId, value)
      .catch(() => {
        setFailed(true);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-[0.7em]">Reading pace</CardTitle>
        <CardDescription>
          The table view and the players see each change after a moment, so you
          can read it aloud first.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div
          role="group"
          aria-label="Reading pace"
          className="flex flex-wrap gap-3"
        >
          {PACES.map(({ value, label }) => (
            <Button
              key={value}
              type="button"
              size="sm"
              variant={value === pace ? "default" : "outline"}
              aria-pressed={value === pace}
              disabled={busy}
              onClick={() => {
                choose(value);
              }}
            >
              {label}
            </Button>
          ))}
        </div>
        {failed && <p role="alert">The reading pace could not be saved.</p>}
      </CardContent>
    </Card>
  );
}
