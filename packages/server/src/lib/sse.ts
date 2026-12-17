export interface SseWritableResponse {
  write: (chunk: string) => boolean;
  end: () => unknown;
  writableEnded?: boolean;
}

export function formatSseData(payload: Record<string, unknown>): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

export function sendSseError(res: SseWritableResponse, message: string): void {
  if (res.writableEnded) return;
  res.write(formatSseData({ error: message }));
  res.end();
}
