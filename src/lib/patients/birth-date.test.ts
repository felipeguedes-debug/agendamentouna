import { describe, expect, it } from "vitest";
import { ageOn, birthdayKeysOf, isBirthDate, nextBirthday, parseBirthDate } from "./birth-date";

// The patient's date of birth (D-114): a calendar day, with no time zone.

const TODAY = "2026-12-15";

describe("parseBirthDate", () => {
  it("reads what the date field and the spreadsheet send", () => {
    expect(parseBirthDate("1980-03-05", TODAY)).toBe("1980-03-05");
    expect(parseBirthDate("5/3/1980", TODAY)).toBe("1980-03-05");
    expect(parseBirthDate("29/02/2000", TODAY)).toBe("2000-02-29");
  });

  it("takes an empty cell as no date", () => {
    expect(parseBirthDate("", TODAY)).toBeNull();
    expect(parseBirthDate("   ", TODAY)).toBeNull();
  });

  it("refuses the future, before 1900 and days that do not exist", () => {
    for (const value of ["2026-12-16", "1899-12-31", "31/02/1990", "29/02/1999", "05/03/80", "março"]) expect(parseBirthDate(value, TODAY), value).toBe("invalid");
    expect(isBirthDate(TODAY, TODAY)).toBe(true);
    expect(isBirthDate("1900-01-01", TODAY)).toBe(true);
  });
});

describe("ageOn", () => {
  it("counts whole years, turning on the day itself", () => {
    expect(ageOn("1980-12-15", "2026-12-14")).toBe(45);
    expect(ageOn("1980-12-15", "2026-12-15")).toBe(46);
    expect(ageOn("2026-12-15", "2026-12-15")).toBe(0);
  });

  it("turns whoever was born on 29 February on the 28th of a common year", () => {
    expect(ageOn("2000-02-29", "2027-02-27")).toBe(26);
    expect(ageOn("2000-02-29", "2027-02-28")).toBe(27);
    expect(ageOn("2000-02-29", "2028-02-28")).toBe(27);
    expect(ageOn("2000-02-29", "2028-02-29")).toBe(28);
  });
});

describe("birthdayKeysOf", () => {
  it("is month and day, as the database trigger writes it", () => {
    expect(birthdayKeysOf(["2026-12-31", "2027-01-01"])).toEqual([1231, 101]);
  });

  it("puts 29 February on the 28th only in the years without it", () => {
    expect(birthdayKeysOf(["2027-02-28"])).toEqual([228, 229]);
    expect(birthdayKeysOf(["2028-02-28"])).toEqual([228]);
    expect(birthdayKeysOf(["2028-02-28", "2028-02-29"])).toEqual([228, 229]);
  });
});

describe("nextBirthday", () => {
  it("is the day within the period on which the person has a birthday", () => {
    expect(nextBirthday("1980-01-02", ["2026-12-31", "2027-01-01", "2027-01-02"])).toBe("2027-01-02");
    expect(nextBirthday("2000-02-29", ["2027-02-27", "2027-02-28"])).toBe("2027-02-28");
    expect(nextBirthday("1980-05-02", ["2026-12-31"])).toBeNull();
  });
});
