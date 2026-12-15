import { addDays, isIsoDate, type IsoDate } from "@/lib/dates/zoned";

/**
 * The patient's date of birth (D-114): optional, a calendar day with no time zone. Pure,
 * so the forms, the import and the birthdays report read and check it the same way.
 */

export const EARLIEST_BIRTH_DATE: IsoDate = "1900-01-01";

const BR_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

export function isBirthDate(date: string, today: IsoDate): date is IsoDate {
  return isIsoDate(date) && EARLIEST_BIRTH_DATE <= date && date <= today;
}

/** "1980-03-05" or "05/03/1980"; null when empty. */
export function parseBirthDate(value: string, today: IsoDate): IsoDate | null | "invalid" {
  const text = value.trim();
  if (!text) return null;
  const match = BR_DATE.exec(text);
  const date = match ? `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}` : text;
  return isBirthDate(date, today) ? date : "invalid";
}

/** The column is a date: Prisma hands it over as midnight UTC. */
export const birthDateToDb = (date: IsoDate | null) => (date ? new Date(`${date}T00:00:00Z`) : null);
export const birthDateFromDb = (date: Date | null): IsoDate | null => date?.toISOString().slice(0, 10) ?? null;

const isLeapYear = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** The day a person has a birthday in `year`: 29 February falls on the 28th in a common year. */
function birthdayIn(birthDate: IsoDate, year: number): IsoDate {
  const monthDay = birthDate.slice(5);
  return `${year}-${monthDay === "02-29" && !isLeapYear(year) ? "02-28" : monthDay}`;
}

export function ageOn(birthDate: IsoDate, date: IsoDate) {
  const year = Number(date.slice(0, 4));
  return year - Number(birthDate.slice(0, 4)) - (date < birthdayIn(birthDate, year) ? 1 : 0);
}

const keyOf = (date: IsoDate) => Number(date.slice(5, 7)) * 100 + Number(date.slice(8));

/** What `Patient.birthdayKey` holds for whoever has a birthday on one of the days: 1215 is 15 December. */
export function birthdayKeysOf(days: readonly IsoDate[]) {
  return days.flatMap((day) => (keyOf(day) === 228 && addDays(day, 1).slice(5) !== "02-29" ? [228, 229] : [keyOf(day)]));
}

export function nextBirthday(birthDate: IsoDate, days: readonly IsoDate[]): IsoDate | null {
  return days.find((day) => birthdayIn(birthDate, Number(day.slice(0, 4))) === day) ?? null;
}
