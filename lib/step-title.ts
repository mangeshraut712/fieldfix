// The list supplies its own numbers. A dot followed by a digit belongs to a measurement.
export function stepTitle(title: string): string {
  return title.trim().replace(/^\d+\.(?!\d)\s*/, "");
}
