/**
 * When the appraisal forms go out by themselves (Alfred, 26 Dec 2026: "on the 1st week of Jan"). On its own, with no
 * imports, because the timetable in the sidebar reads it on every page.
 */
export const addDays = (key: string, n: number): string => new Date(Date.parse(`${key}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The first working day after New Year's Day (and its Monday off when it falls on a Sunday): 2027 → 4 January. */
export function formsDay(year: number): string {
  const weekday = (key: string) => new Date(`${key}T00:00:00Z`).getUTCDay();
  let day = weekday(`${year}-01-01`) === 0 ? `${year}-01-03` : `${year}-01-02`;
  while ([0, 6].includes(weekday(day))) day = addDays(day, 1);
  return day;
}

/** The forms go out on that day; a morning that was missed is made up until 7 January. */
export const formsWindow = (today: string): boolean => {
  const year = Number(today.slice(0, 4));
  return today >= formsDay(year) && today <= `${year}-01-07`;
};
