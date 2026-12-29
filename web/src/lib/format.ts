export function formatDate(isoTimestamp: string): string {
  return new Date(isoTimestamp).toLocaleDateString();
}

export function formatDateTime(isoTimestamp: string): string {
  return new Date(isoTimestamp).toLocaleString();
}
