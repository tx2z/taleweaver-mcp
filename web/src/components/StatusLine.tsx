/** The one-line message of a list that is loading, failed to load, or is empty. */
export function StatusLine({
  status,
  subject,
  empty,
}: {
  status: "loading" | "error" | "empty"
  /** What is being loaded, lowercase with its article, e.g. "the party". */
  subject: string
  empty?: string
}) {
  if (status === "loading") return <p>Loading {subject}...</p>
  if (status === "error")
    return <p role="alert">{subject.charAt(0).toUpperCase() + subject.slice(1)} could not be loaded.</p>
  return <p>{empty}</p>
}
