import { useStrings } from "@/lib/i18n";

/** The one-line message of a list that is loading, failed to load, or is empty. */
export function StatusLine({
  status,
  subject,
  empty,
}: {
  status: "loading" | "error" | "empty";
  /** What is being loaded, lowercase with its article, e.g. "the party". */
  subject: string;
  empty?: string;
}) {
  const t = useStrings();
  if (status === "loading") return <p>{t.loading(subject)}</p>;
  if (status === "error") return <p role="alert">{t.loadFailed(subject)}</p>;
  return <p>{empty}</p>;
}
