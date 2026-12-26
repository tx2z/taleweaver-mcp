import { Link } from "@/lib/router";

export function NotFound({ what }: { what: string }) {
  return (
    <p>
      {what} not found.{" "}
      <Link to="/" className="underline">
        Back to your campaigns
      </Link>
    </p>
  );
}
