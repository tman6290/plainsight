const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function timePart(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function datePart(date: Date): string {
  return `${date.getDate()} ${MONTHS[date.getMonth()] ?? ""} ${date.getFullYear()}`;
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** "30 Nov 2026, 09:15" in local time, 24-hour clock. Returns the input if it is not a date. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${datePart(date)}, ${timePart(date)}`;
}

/** Time only, or date and time when the day differs from the captured day. */
export function formatReceived(
  receivedIso: string,
  capturedIso: string,
): string {
  const received = new Date(receivedIso);
  const captured = new Date(capturedIso);
  if (Number.isNaN(received.getTime())) return receivedIso;
  if (Number.isNaN(captured.getTime()) || sameDay(received, captured)) {
    return timePart(received);
  }
  return `${datePart(received)}, ${timePart(received)}`;
}

/** "1 Dec, 11:30" in local time: day, month and time, no year. Returns the input if it is not a date. */
export function formatDayTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getDate()} ${MONTHS[date.getMonth()] ?? ""}, ${timePart(date)}`;
}
