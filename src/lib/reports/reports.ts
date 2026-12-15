import type { Prisma } from "@/generated/prisma/client";
import { AgendaError } from "@/lib/agenda/errors";
import { agendaTimeZone } from "@/lib/agenda/time-zone";
import { ownProfessionalIds } from "@/lib/appointments/appointments";
import { OPEN_STATUSES, PREDICTED_STATUSES } from "@/lib/appointments/status";
import type { PracticeContext } from "@/lib/auth/access";
import { can, type Permission } from "@/lib/auth/permissions";
import { isUuid, type PracticeScopedClient } from "@/lib/db";
import { addDays, startOfZonedDay, todayIn, toZoned, type IsoDate } from "@/lib/dates/zoned";
import { chunks } from "@/lib/imports/sheet";
import { noShowRate, valueRealization } from "@/lib/indicators/rules";
import { ageOn, birthDateFromDb, birthdayKeysOf, nextBirthday } from "@/lib/patients/birth-date";
import { patientActivity } from "@/lib/patients/patients";
import { formatPhone } from "@/lib/patients/phone";
import {
  billingBy,
  billingOf,
  birthdayDays,
  groupRows,
  insuranceGroup,
  lastMonths,
  leadSourceGroup,
  monthRange,
  monthsBefore,
  noShowsBy,
  REPORT_GROUPS,
  type BirthdayPeriod,
  type Month,
  type ReactivationMonths,
  type ReportFact,
} from "./rules";

/**
 * The reports of D-113, one practice at a time through its scoped client. The arithmetic is
 * in ./rules.ts. An appointment sits on the day and hour of its own location (D-03); what
 * is the patient's, such as the last visit, uses the agenda's time zone, as on the Pacientes
 * screen (D-41). Lists of patients are narrowed and counted in the database: a practice may
 * have 50 thousand (D-50). Erased patients stay in the sums and out of every list (D-28).
 */

/** Rows of each list on screen; the spreadsheet takes all of them. */
export const SCREEN_ROWS = 300;
/** Two or more in twelve months is who keeps missing. */
export const REPEAT_NO_SHOWS = 2;
const YEAR = 12;
const QUERY_CHUNK = 1000;

type ListOptions = { limit?: number };

function assertCan({ access }: PracticeContext, permission: Permission) {
  if (!can(access.role, permission)) throw new AgendaError("not_allowed", `Missing ${permission}`);
}

/** Everyone's appointments with `permission`, or only the professional's own with "reports:own". */
async function visibleFilter(context: PracticeContext, permission: Permission): Promise<{ ownOnly: boolean; where: Prisma.AppointmentWhereInput }> {
  if (can(context.access.role, permission)) return { ownOnly: false, where: {} };
  assertCan(context, "reports:own");
  return { ownOnly: true, where: { professionalId: { in: await ownProfessionalIds(context) } } };
}

const zonedDate = (instant: Date, timeZone: string): IsoDate => toZoned(instant, timeZone).date;

/** The month's appointments: a day of margin on each side, and the local date decides. */
async function factsOf(db: PracticeScopedClient, month: Month, where: Prisma.AppointmentWhereInput, timeZone: string, now: Date): Promise<ReportFact[]> {
  const { start, endExclusive } = monthRange(month);
  const rows = await db.appointment.findMany({
    where: { ...where, startsAt: { gte: startOfZonedDay(addDays(start, -1), timeZone), lt: startOfZonedDay(addDays(endExclusive, 1), timeZone) } },
    orderBy: { startsAt: "asc" },
    select: {
      status: true,
      startsAt: true,
      priceCents: true,
      insurance: true,
      leadSource: true,
      patient: { select: { leadSource: true } },
      professionalId: true,
      professional: { select: { name: true } },
      appointmentTypeId: true,
      appointmentType: { select: { name: true } },
      locationId: true,
      location: { select: { name: true, timeZone: true } },
    },
  });
  return rows.flatMap((row) => {
    const local = toZoned(row.startsAt, row.location.timeZone);
    if (local.date < start || local.date >= endExclusive) return [];
    return [
      {
        status: row.status,
        priceCents: row.priceCents,
        // D-13: Sem baixa only from the end of the appointment's own local day.
        dayOver: local.date < todayIn(row.location.timeZone, now),
        typeId: row.appointmentTypeId,
        typeName: row.appointmentType.name,
        professionalId: row.professionalId,
        professionalName: row.professional.name,
        locationId: row.locationId,
        locationName: row.location.name,
        insurance: row.insurance,
        // Appointments made before the registration said it take the patient's (D-115).
        leadSource: row.leadSource ?? row.patient.leadSource,
        weekday: local.weekday,
        hour: local.hour,
      },
    ];
  });
}

/** Previsto and realizado month by month, summed in the database on each location's calendar. */
async function monthlyBilling(db: PracticeScopedClient, months: Month[], where: Prisma.AppointmentWhereInput) {
  const locations = await db.location.findMany({ select: { id: true, timeZone: true } });
  const zones = groupRows(locations, ({ timeZone }) => ({ key: timeZone, label: timeZone }));
  return Promise.all(
    months.map(async (month) => {
      const { start, endExclusive } = monthRange(month);
      const groups = await Promise.all(
        zones.map(({ key: timeZone, rows }) =>
          db.appointment.groupBy({
            by: ["status"],
            where: { ...where, locationId: { in: rows.map(({ id }) => id) }, startsAt: { gte: startOfZonedDay(start, timeZone), lt: startOfZonedDay(endExclusive, timeZone) } },
            _sum: { priceCents: true },
          }),
        ),
      );
      const { predictedCents, realizedCents } = valueRealization(
        groups.flat().map((group) => ({ status: group.status, priceCents: group._sum.priceCents ?? 0, dayOver: false, typeId: "", typeName: "" })),
      );
      return { month, predictedCents, realizedCents };
    }),
  );
}

export async function loadBilling(context: PracticeContext, month: Month, now = new Date()) {
  const { ownOnly, where } = await visibleFilter(context, "reports:billing");
  const { db } = context;
  const timeZone = await agendaTimeZone(db);
  const [facts, months] = await Promise.all([factsOf(db, month, where, timeZone, now), monthlyBilling(db, lastMonths(month, YEAR), where)]);
  return {
    ownOnly,
    total: billingOf(facts),
    byProfessional: billingBy(facts, REPORT_GROUPS.professional),
    byType: billingBy(facts, REPORT_GROUPS.type),
    byInsurance: billingBy(facts, REPORT_GROUPS.insurance),
    byLocation: billingBy(facts, REPORT_GROUPS.location),
    byLeadSource: billingBy(facts, REPORT_GROUPS.leadSource),
    months,
  };
}

const PREDICTED = { status: { in: [...PREDICTED_STATUSES] } } satisfies Prisma.AppointmentWhereInput;

function countBy<Row>(rows: readonly Row[], of: (row: Row) => { key: string; label: string }) {
  return groupRows(rows, of)
    .map(({ key, label, rows: group }) => ({ key, label, count: group.length }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR"));
}

/**
 * Who is registered, who was seen in the twelve months up to the chosen one, and who is new
 * in it: the first appointment neither canceled nor rescheduled. The source is the one in the
 * registration (D-115); without it, the one that appointment has.
 */
export async function loadPatientsReport(context: PracticeContext, month: Month, { limit }: ListOptions = {}) {
  assertCan(context, "reports:agenda");
  const { db } = context;
  const timeZone = await agendaTimeZone(db);
  const { start, endExclusive } = monthRange(month);
  const from = startOfZonedDay(addDays(start, -1), timeZone);
  const to = startOfZonedDay(addDays(endExclusive, 1), timeZone);
  const yearStart = startOfZonedDay(monthRange(lastMonths(month, YEAR)[0]).start, timeZone);
  const [registered, active, candidates] = await Promise.all([
    db.patient.count({ where: { anonymizedAt: null } }),
    db.patient.count({ where: { anonymizedAt: null, appointments: { some: { status: "COMPLETED", startsAt: { gte: yearStart, lt: startOfZonedDay(endExclusive, timeZone) } } } } }),
    db.patient.findMany({
      where: {
        anonymizedAt: null,
        AND: [{ appointments: { some: { ...PREDICTED, startsAt: { gte: from, lt: to } } } }, { appointments: { none: { ...PREDICTED, startsAt: { lt: from } } } }],
      },
      select: {
        id: true,
        name: true,
        phone: true,
        leadSource: true,
        referredBy: true,
        appointments: {
          where: PREDICTED,
          orderBy: { startsAt: "asc" },
          take: 1,
          select: { startsAt: true, status: true, insurance: true, leadSource: true, professional: { select: { name: true } }, location: { select: { timeZone: true } } },
        },
      },
    }),
  ]);
  const newPatients = candidates
    .flatMap(({ appointments: [first], ...patient }) => {
      const firstDate = zonedDate(first.startsAt, first.location.timeZone);
      if (firstDate < start || firstDate >= endExclusive) return [];
      const source = leadSourceGroup(patient.leadSource ?? first.leadSource);
      const insurance = insuranceGroup(first.insurance);
      return [
        {
          source,
          insurance,
          row: {
            id: patient.id,
            name: patient.name,
            phone: formatPhone(patient.phone),
            firstDate,
            status: first.status,
            professionalName: first.professional.name,
            leadSource: source.label,
            referredBy: patient.referredBy,
            insurance: insurance.label,
          },
        },
      ];
    })
    .sort((a, b) => b.row.firstDate.localeCompare(a.row.firstDate) || a.row.name.localeCompare(b.row.name, "pt-BR"));
  return {
    registered,
    active,
    newCount: newPatients.length,
    byLeadSource: countBy(newPatients, (patient) => patient.source),
    byInsurance: countBy(newPatients, (patient) => patient.insurance),
    newPatients: newPatients.slice(0, limit).map(({ row }) => row),
  };
}

export async function loadNoShows(context: PracticeContext, month: Month, now = new Date()) {
  const { ownOnly, where } = await visibleFilter(context, "reports:agenda");
  const facts = await factsOf(context.db, month, where, await agendaTimeZone(context.db), now);
  const count = (status: ReportFact["status"]) => facts.filter((fact) => fact.status === status).length;
  return {
    ownOnly,
    total: noShowRate(facts),
    canceledByPatient: count("CANCELED_BY_PATIENT"),
    rescheduled: count("RESCHEDULED"),
    byWeekday: noShowsBy(facts, REPORT_GROUPS.weekday),
    byHour: noShowsBy(facts, REPORT_GROUPS.hour),
    byProfessional: noShowsBy(facts, REPORT_GROUPS.professional),
    byType: noShowsBy(facts, REPORT_GROUPS.type),
  };
}

/** Name, phone, consent, last visit and next appointment of each id, in batches: a spreadsheet may have thousands. */
async function patientRows(context: PracticeContext, ids: string[], timeZone: string, now: Date) {
  const rows = new Map<string, { id: string; name: string; phone: string; consent: "granted" | "refused" | "unknown"; lastDate: IsoDate | null; nextDate: IsoDate | null }>();
  for (const chunk of chunks(ids, QUERY_CHUNK)) {
    const [patients, activity] = await Promise.all([context.db.patient.findMany({ where: { id: { in: chunk } }, select: { id: true, name: true, phone: true } }), patientActivity(context, chunk, now)]);
    for (const patient of patients) {
      const { consent, lastVisitAt, nextAppointmentAt } = activity(patient.id);
      rows.set(patient.id, {
        id: patient.id,
        name: patient.name,
        phone: formatPhone(patient.phone),
        consent,
        lastDate: lastVisitAt && zonedDate(lastVisitAt, timeZone),
        nextDate: nextAppointmentAt && zonedDate(nextAppointmentAt, timeZone),
      });
    }
  }
  return rows;
}

/** Who missed two or more appointments in the last twelve months, the most first. */
export async function loadRepeatNoShows(context: PracticeContext, { limit }: ListOptions = {}, now = new Date()) {
  assertCan(context, "reports:agenda");
  const { db } = context;
  const timeZone = await agendaTimeZone(db);
  const groups = await db.appointment.groupBy({
    by: ["patientId"],
    where: { status: "NO_SHOW", startsAt: { gte: startOfZonedDay(monthsBefore(todayIn(timeZone, now), YEAR), timeZone) }, patient: { is: { anonymizedAt: null } } },
    _count: { patientId: true },
    _max: { startsAt: true },
    having: { patientId: { _count: { gte: REPEAT_NO_SHOWS } } },
    orderBy: [{ _count: { patientId: "desc" } }, { _max: { startsAt: "desc" } }, { patientId: "asc" }],
  });
  const shown = groups.slice(0, limit);
  const patients = await patientRows(context, shown.map((group) => group.patientId), timeZone, now);
  return {
    total: groups.length,
    rows: shown.map((group) => ({ ...patients.get(group.patientId)!, noShows: group._count.patientId, lastNoShowDate: zonedDate(group._max.startsAt!, timeZone) })),
  };
}

/** Birthdays of the period, in order, with the age each person turns (D-114). */
export async function loadBirthdays(context: PracticeContext, period: BirthdayPeriod, { limit }: ListOptions = {}, now = new Date()) {
  assertCan(context, "reports:agenda");
  const { db } = context;
  const timeZone = await agendaTimeZone(db);
  const days = birthdayDays(period, todayIn(timeZone, now));
  const [registered, withBirthDate, people] = await Promise.all([
    db.patient.count({ where: { anonymizedAt: null } }),
    db.patient.count({ where: { anonymizedAt: null, birthDate: { not: null } } }),
    db.patient.findMany({ where: { anonymizedAt: null, birthdayKey: { in: birthdayKeysOf(days) } }, select: { id: true, name: true, birthDate: true } }),
  ]);
  const birthdays = people
    .flatMap(({ id, name, birthDate }) => {
      const born = birthDateFromDb(birthDate)!;
      const date = nextBirthday(born, days);
      return date ? [{ id, name, date, age: ageOn(born, date) }] : [];
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, "pt-BR"));
  const shown = birthdays.slice(0, limit);
  const patients = await patientRows(context, shown.map((row) => row.id), timeZone, now);
  return { registered, withBirthDate, total: birthdays.length, rows: shown.map((row) => ({ ...patients.get(row.id)!, ...row })) };
}

/**
 * Who was seen, has not come back for `months` and has nothing booked, whoever missed least
 * recently last. The filter takes who was already seen by that professional. A list for a
 * person to contact: the cadence's consent covers appointment reminders, not this (D-113).
 */
export async function loadReactivation(context: PracticeContext, input: { months: ReactivationMonths; professionalId?: string }, { limit }: ListOptions = {}, now = new Date()) {
  assertCan(context, "reports:agenda");
  const { db } = context;
  const timeZone = await agendaTimeZone(db);
  const today = todayIn(timeZone, now);
  const professionalId = input.professionalId && isUuid(input.professionalId) ? input.professionalId : undefined;
  const where = {
    anonymizedAt: null,
    AND: [
      { appointments: { some: { status: "COMPLETED", ...(professionalId ? { professionalId } : {}) } } },
      { appointments: { none: { status: "COMPLETED", startsAt: { gte: startOfZonedDay(addDays(monthsBefore(today, input.months), 1), timeZone) } } } },
      { appointments: { none: { status: { in: [...OPEN_STATUSES] }, startsAt: { gte: startOfZonedDay(today, timeZone) } } } },
    ],
  } satisfies Prisma.PatientWhereInput;
  const [total, groups] = await Promise.all([
    db.patient.count({ where }),
    db.appointment.groupBy({
      by: ["patientId"],
      where: { status: "COMPLETED", patient: { is: where } },
      _max: { startsAt: true },
      orderBy: [{ _max: { startsAt: "desc" } }, { patientId: "asc" }],
      ...(limit === undefined ? {} : { take: limit }),
    }),
  ]);
  const ids = groups.map((group) => group.patientId);
  const [patients, lastVisits] = await Promise.all([patientRows(context, ids, timeZone, now), lastVisitDetails(db, ids)]);
  return {
    total,
    rows: ids.map((id) => ({ ...patients.get(id)!, lastProfessionalName: lastVisits.get(id)!.professional.name, lastTypeName: lastVisits.get(id)!.appointmentType.name })),
  };
}

async function lastVisitDetails(db: PracticeScopedClient, ids: string[]) {
  const last = new Map<string, { professional: { name: string }; appointmentType: { name: string } }>();
  for (const chunk of chunks(ids, QUERY_CHUNK)) {
    const visits = await db.appointment.findMany({
      where: { patientId: { in: chunk }, status: "COMPLETED" },
      orderBy: { startsAt: "asc" },
      select: { patientId: true, professional: { select: { name: true } }, appointmentType: { select: { name: true } } },
    });
    // In order, so the latest one stays.
    for (const visit of visits) last.set(visit.patientId, visit);
  }
  return last;
}

/** The professionals the reactivation list can be narrowed to, deactivated ones included: their patients still count. */
export async function reportProfessionals(context: PracticeContext) {
  assertCan(context, "reports:agenda");
  return context.db.professional.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
}
