import { t } from "./i18n/index.js";

const pad = (value: number): string => String(value).padStart(2, "0");

/** "09:21" in the phone's local time, 24-hour. */
export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** "30 Nov 2026, 09:21": local time, 24-hour, day before month. */
export function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const month = t("date.months").split(",")[date.getMonth()] ?? "";
  return `${date.getDate()} ${month} ${date.getFullYear()}, ${formatTime(iso)}`;
}
