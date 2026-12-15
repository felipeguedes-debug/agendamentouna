import type { LeadSource } from "@/generated/prisma/enums";
import { isValidEmail, normalizeEmail } from "@/lib/domain/email";
import { isLeadSource } from "@/lib/domain/labels";
import { formatPhone, normalizePhone } from "./phone";

/**
 * The patient's registration for the practice's relationship with them (D-115): how they
 * got to know the practice, contact, address and who answers for them. All optional. Pure,
 * so the screens, the booking form and the spreadsheet read and check it the same way.
 */

export const STATES = [
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA",
  "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO",
] as const;

/** In the order of the form and of the spreadsheet. */
export const PROFILE_FIELDS = [
  "leadSource",
  "referredBy",
  "email",
  "cpf",
  "occupation",
  "postalCode",
  "addressStreet",
  "addressNumber",
  "addressComplement",
  "addressDistrict",
  "addressCity",
  "addressState",
  "guardianName",
  "guardianPhone",
  "guardianRelationship",
] as const;

export type ProfileField = (typeof PROFILE_FIELDS)[number];

/** As `Patient` holds it. */
export type PatientProfile = { [Field in ProfileField]: (Field extends "leadSource" ? LeadSource : string) | null };

/** As people type it. A field that is not there is left as it is; an empty one is cleared. */
export type ProfileInput = Partial<Record<ProfileField, string>>;

/** The same fields in a form: empty where there is nothing. */
export type ProfileForm = Record<ProfileField, string>;

export type ProfileProblem = { field: ProfileField; reason: "invalid" | "too_long" };

export const PROFILE_LIMITS = {
  referredBy: 120,
  email: 254,
  occupation: 80,
  addressStreet: 160,
  addressNumber: 20,
  addressComplement: 80,
  addressDistrict: 80,
  addressCity: 80,
  guardianName: 120,
  guardianRelationship: 40,
} as const satisfies Partial<Record<ProfileField, number>>;

const CPF_DIGITS = 11;
const POSTAL_CODE_DIGITS = 8;

const digitsOf = (text: string) => text.replace(/\D/g, "");

/** The check digit over the ones before it: weights down to 2, modulo 11. */
function cpfCheckDigit(digits: string) {
  const sum = [...digits].reduce((total, digit, index) => total + Number(digit) * (digits.length + 1 - index), 0);
  return ((sum * 10) % 11) % 10;
}

export function parseCpf(text: string): string | "invalid" {
  const cpf = digitsOf(text);
  // 111.111.111-11 and the like have the right check digits and are nobody's.
  if (cpf.length !== CPF_DIGITS || /^(\d)\1+$/.test(cpf)) return "invalid";
  return cpfCheckDigit(cpf.slice(0, 9)) === Number(cpf[9]) && cpfCheckDigit(cpf.slice(0, 10)) === Number(cpf[10]) ? cpf : "invalid";
}

export function parsePostalCode(text: string): string | "invalid" {
  const digits = digitsOf(text);
  return digits.length === POSTAL_CODE_DIGITS ? digits : "invalid";
}

/** A spreadsheet drops the zeros a number starts with: "01310-100" comes back as 1310100. */
export function restoreLeadingZeros(field: "cpf" | "postalCode", text: string) {
  if (field === "cpf") return /^\d{9,10}$/.test(text) ? text.padStart(CPF_DIGITS, "0") : text;
  return /^\d{7}$/.test(text) ? text.padStart(POSTAL_CODE_DIGITS, "0") : text;
}

type Read = { value: string | null } | { reason: ProfileProblem["reason"] };

const when = (valid: boolean, value: string): Read => (valid ? { value } : { reason: "invalid" });
const unlessInvalid = (value: string | "invalid"): Read => when(value !== "invalid", value);

/** The value to store, or why it cannot be. */
function readField(field: ProfileField, text: string): Read {
  if (!text) return { value: null };
  switch (field) {
    case "leadSource":
      return when(isLeadSource(text), text);
    case "email": {
      const email = normalizeEmail(text);
      return email.length > PROFILE_LIMITS.email ? { reason: "too_long" } : when(isValidEmail(email), email);
    }
    case "cpf":
      return unlessInvalid(parseCpf(text));
    case "postalCode":
      return unlessInvalid(parsePostalCode(text));
    case "addressState": {
      const state = text.toUpperCase();
      return when((STATES as readonly string[]).includes(state), state);
    }
    case "guardianPhone":
      return unlessInvalid(normalizePhone(text) ?? "invalid");
    default:
      return text.length > PROFILE_LIMITS[field] ? { reason: "too_long" } : { value: text };
  }
}

export function readProfile(input: ProfileInput): { profile: Partial<PatientProfile>; problems: ProfileProblem[] } {
  const profile: Partial<Record<ProfileField, string | null>> = {};
  const problems: ProfileProblem[] = [];
  for (const field of PROFILE_FIELDS) {
    // It may come straight from a Server Action's argument, where the type promises nothing.
    const typed: unknown = input[field];
    if (typed === undefined) continue;
    const read: Read = typeof typed === "string" ? readField(field, typed.replace(/\s+/g, " ").trim()) : { reason: "invalid" };
    if ("reason" in read) problems.push({ field, reason: read.reason });
    else profile[field] = read.value;
  }
  return { profile: profile as Partial<PatientProfile>, problems };
}

export function formatCpf(cpf: string | null) {
  return cpf ? cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : "";
}

export function formatPostalCode(postalCode: string | null) {
  return postalCode ? postalCode.replace(/^(\d{5})(\d{3})$/, "$1-$2") : "";
}

const FORMATS: Partial<Record<ProfileField, (value: string | null) => string>> = { cpf: formatCpf, postalCode: formatPostalCode, guardianPhone: formatPhone };

/** What a form starts from, as people read it. */
export function profileForm(profile?: PatientProfile): ProfileForm {
  return Object.fromEntries(
    PROFILE_FIELDS.map((field) => {
      const value = profile?.[field] ?? null;
      return [field, FORMATS[field]?.(value) ?? value ?? ""];
    }),
  ) as ProfileForm;
}

type Address = Pick<PatientProfile, "postalCode" | "addressStreet" | "addressNumber" | "addressComplement" | "addressDistrict" | "addressCity" | "addressState">;

/** One line, as on an envelope: "Rua Exemplo, 77 · Centro · Fortaleza/CE · CEP 60000-000". */
export function formatAddress(address: Address) {
  const join = (parts: (string | null)[], separator: string) => parts.filter(Boolean).join(separator);
  return join(
    [
      join([address.addressStreet, address.addressNumber, address.addressComplement], ", "),
      address.addressDistrict,
      join([address.addressCity, address.addressState], "/"),
      address.postalCode ? `CEP ${formatPostalCode(address.postalCode)}` : null,
    ],
    " · ",
  );
}
