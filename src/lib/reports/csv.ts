import { toCsv } from "@/lib/imports/csv";

/**
 * A report as a spreadsheet (D-113). Names and insurances are typed by people, so a cell
 * that Excel would run as a formula goes out with an apostrophe in front. The byte order
 * mark makes Excel read the accents, as in the import templates.
 */
export function reportCsv(rows: string[][]) {
  return `﻿${toCsv(rows.map((row) => row.map((cell) => (/^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell))))}`;
}
