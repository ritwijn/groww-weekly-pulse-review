const IST = "Asia/Kolkata";

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: IST });
const shortDateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: IST });
const dateTimeFmt = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: IST,
});
const numberFmt = new Intl.NumberFormat("en-IN");

export const formatDate = (d: Date) => dateFmt.format(d);
export const formatShortDate = (d: Date) => shortDateFmt.format(d);
export const formatDateTimeIst = (d: Date) => `${dateTimeFmt.format(d)} IST`;
export const formatNumber = (n: number) => numberFmt.format(n);

export const SOURCE_LABEL = { play_store: "Play Store", app_store: "App Store" } as const;
export const DATASET_LABEL = { seed: "Initial dataset", scraped: "Scraped" } as const;
