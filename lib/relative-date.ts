export function formatRelativeDate(value: string): { relative: string; absolute: string } {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return { relative: "Data non disponibile", absolute: "" };
  const seconds = Math.round((timestamp - Date.now()) / 1000);
  const absolute = new Intl.DateTimeFormat("it-IT", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(timestamp);
  const units: Array<[number, Intl.RelativeTimeFormatUnit]> = [
    [60, "second"],
    [60, "minute"],
    [24, "hour"],
    [7, "day"],
    [4.35, "week"],
    [12, "month"],
    [Number.POSITIVE_INFINITY, "year"],
  ];
  let amount = seconds;
  for (const [step, unit] of units) {
    if (Math.abs(amount) < step) {
      return {
        relative: new Intl.RelativeTimeFormat("it-IT", { numeric: "auto" })
          .format(Math.round(amount), unit),
        absolute,
      };
    }
    amount /= step;
  }
  return { relative: absolute, absolute };
}
