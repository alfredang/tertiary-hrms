export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Payslips dated in the month (stored at the server's midnight of the 1st, UTC or Singapore). */
export function monthRange(month: number, year: number) {
  return { gte: new Date(Date.UTC(year, month - 1, 1) - 14 * 3600_000), lt: new Date(Date.UTC(year, month, 1) - 14 * 3600_000) };
}
