import { type VariantProps, cva } from "class-variance-authority";

/**
 * 8bitcn card.
 *
 * <Card>
 *   <CardHeader>
 *     <CardTitle>Quest log</CardTitle>
 *     <CardDescription>3 quests active</CardDescription>
 *   </CardHeader>
 *   <CardContent>Slay the dragon.</CardContent>
 * </Card>
 *
 * font="retro" turns the pixel font on for a part and everything inside it; only CardTitle is pixel by default.
 */

import { cn } from "@/lib/utils";

import {
  Card as ShadcnCard,
  CardContent as ShadcnCardContent,
  CardDescription as ShadcnCardDescription,
  CardHeader as ShadcnCardHeader,
  CardTitle as ShadcnCardTitle,
} from "@/components/ui/card";

import "./styles/retro.css";

export const cardVariants = cva("", {
  variants: {
    font: {
      normal: "",
      retro: "retro",
    },
  },
  defaultVariants: {
    font: "retro",
  },
});

export interface BitCardProps
  extends React.ComponentProps<"div">, VariantProps<typeof cardVariants> {
  asChild?: boolean;
}

function Card({ className, font, ...props }: BitCardProps) {
  return (
    <div
      className={cn(
        "relative bg-card text-card-foreground border-y-6 border-foreground dark:border-ring p-0!",
        className,
      )}
    >
      <ShadcnCard
        {...props}
        className={cn(
          "rounded-none border-0 w-full! h-full flex flex-col bg-card text-card-foreground shadow-none",
          font === "retro" && "retro",
          className,
        )}
      />

      <div
        className={cn(
          "absolute inset-0 border-x-6 -mx-1.5 border-inherit pointer-events-none",
        )}
        aria-hidden="true"
      />
    </div>
  );
}

/** Parts use the readable body font unless `font="retro"`; the title is the exception and defaults to the pixel font. */
function CardHeader({ className, font, ...props }: BitCardProps) {
  return (
    <ShadcnCardHeader
      {...props}
      className={cn(font === "retro" && "retro", className)}
    />
  );
}

function CardTitle({ className, font, ...props }: BitCardProps) {
  return (
    <ShadcnCardTitle
      {...props}
      className={cn(font !== "normal" && "retro", className)}
    />
  );
}

function CardDescription({ className, font, ...props }: BitCardProps) {
  return (
    <ShadcnCardDescription
      {...props}
      className={cn(font === "retro" && "retro", className)}
    />
  );
}

function CardContent({ className, font, ...props }: BitCardProps) {
  return (
    <ShadcnCardContent
      {...props}
      className={cn("flex-1", font === "retro" && "retro", className)}
    />
  );
}

export { Card, CardHeader, CardTitle, CardDescription, CardContent };
