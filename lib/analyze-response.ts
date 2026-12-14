import type { AnalyzeResult } from "./types";

/** Read JSON route errors while tolerating text/HTML errors from an upstream host. */
export async function readAnalyzeResponse(response: Response): Promise<AnalyzeResult> {
  const fallback = `The server could not complete the analysis (${response.status}). Please try again.`;
  let json;
  try {
    json = await response.json();
  } catch {
    throw new Error(response.ok ? "The server returned an unreadable answer. Please try again." : fallback);
  }
  if (!response.ok) {
    const message = json?.error;
    throw new Error(typeof message === "string" && message.trim() ? message : fallback);
  }
  return json;
}
