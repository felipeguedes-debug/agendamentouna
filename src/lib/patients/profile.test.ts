import { describe, expect, it } from "vitest";
import { formatAddress, formatCpf, formatPostalCode, parseCpf, parsePostalCode, PROFILE_FIELDS, profileForm, readProfile, restoreLeadingZeros, STATES, type PatientProfile } from "./profile";

// The patient's registration for the practice's relationship with them (D-115): how each
// field is read and checked, the same in the screens and in the spreadsheet. The CPFs are
// the usual documentation examples, of nobody.

describe("parseCpf", () => {
  it("keeps the eleven digits, however they are typed", () => {
    expect(parseCpf("111.444.777-35")).toBe("11144477735");
    expect(parseCpf(" 52998224725 ")).toBe("52998224725");
    expect(formatCpf("11144477735")).toBe("111.444.777-35");
    expect(formatCpf(null)).toBe("");
  });

  it("refuses wrong check digits, repeated digits and other sizes", () => {
    for (const cpf of ["111.444.777-34", "111.444.777-53", "111.111.111-11", "1114447773", "111444777350", "abc"]) expect(parseCpf(cpf), cpf).toBe("invalid");
  });
});

describe("parsePostalCode", () => {
  it("keeps the eight digits", () => {
    expect(parsePostalCode("60000-000")).toBe("60000000");
    expect(parsePostalCode("6000000")).toBe("invalid");
    expect(formatPostalCode("60000000")).toBe("60000-000");
    expect(formatPostalCode(null)).toBe("");
  });
});

describe("restoreLeadingZeros", () => {
  it("gives back the zeros a spreadsheet dropped, and leaves the rest as typed", () => {
    expect(restoreLeadingZeros("cpf", "1234567890")).toBe("01234567890");
    expect(restoreLeadingZeros("postalCode", "1310100")).toBe("01310100");
    for (const typed of ["111.444.777-35", "12345", ""]) expect(restoreLeadingZeros("cpf", typed)).toBe(typed);
    expect(restoreLeadingZeros("postalCode", "131010")).toBe("131010");
  });
});

describe("readProfile", () => {
  it("reads every field, normalized", () => {
    const { profile, problems } = readProfile({
      leadSource: "DOCTOR_REFERRAL",
      referredBy: "  Dr.  Exemplo ",
      email: " Maria@Example.com ",
      cpf: "111.444.777-35",
      occupation: "Professora",
      postalCode: "60000-000",
      addressStreet: "Rua Exemplo",
      addressNumber: "77",
      addressComplement: "Ap. 101",
      addressDistrict: "Centro",
      addressCity: "Fortaleza",
      addressState: "ce",
      guardianName: "José Exemplo",
      guardianPhone: "(85) 90000-0009",
      guardianRelationship: "Pai",
    });
    expect(problems).toEqual([]);
    expect(profile).toEqual({
      leadSource: "DOCTOR_REFERRAL",
      referredBy: "Dr. Exemplo",
      email: "maria@example.com",
      cpf: "11144477735",
      occupation: "Professora",
      postalCode: "60000000",
      addressStreet: "Rua Exemplo",
      addressNumber: "77",
      addressComplement: "Ap. 101",
      addressDistrict: "Centro",
      addressCity: "Fortaleza",
      addressState: "CE",
      guardianName: "José Exemplo",
      guardianPhone: "+5585900000009",
      guardianRelationship: "Pai",
    });
    expect(Object.keys(profile).sort()).toEqual([...PROFILE_FIELDS].sort());
  });

  it("is all optional: empty clears, and what did not come stays out", () => {
    expect(readProfile({})).toEqual({ profile: {}, problems: [] });
    expect(readProfile({ email: " ", cpf: "", leadSource: "", guardianPhone: "" })).toEqual({ profile: { email: null, cpf: null, leadSource: null, guardianPhone: null }, problems: [] });
  });

  it("says which fields are wrong, and why", () => {
    const { problems } = readProfile({
      leadSource: "TV",
      email: "maria.example.com",
      cpf: "123",
      postalCode: "1",
      addressState: "XX",
      guardianPhone: "123",
      occupation: "x".repeat(81),
    });
    expect(problems).toEqual([
      { field: "leadSource", reason: "invalid" },
      { field: "email", reason: "invalid" },
      { field: "cpf", reason: "invalid" },
      { field: "occupation", reason: "too_long" },
      { field: "postalCode", reason: "invalid" },
      { field: "addressState", reason: "invalid" },
      { field: "guardianPhone", reason: "invalid" },
    ]);
  });

  it("ignores what is not a field of the registration, and what is not text", () => {
    const { profile } = readProfile({ occupation: "Professora", practiceId: "outra", anonymizedAt: "agora" } as never);
    expect(profile).toEqual({ occupation: "Professora" });
    // A word the code uses inside is a word like any other.
    expect(readProfile({ referredBy: "invalid" }).profile).toEqual({ referredBy: "invalid" });
    expect(readProfile({ occupation: { set: "x" } } as never)).toEqual({ profile: {}, problems: [{ field: "occupation", reason: "invalid" }] });
  });

  it("knows the 27 states", () => {
    expect(STATES).toHaveLength(27);
    expect(new Set(STATES).size).toBe(27);
  });
});

describe("profileForm", () => {
  it("starts empty, and reads back as what is stored", () => {
    expect(new Set(Object.values(profileForm()))).toEqual(new Set([""]));
    const stored = readProfile({ leadSource: "GOOGLE", cpf: "11144477735", postalCode: "60000000", guardianPhone: "85900000009", addressCity: "Fortaleza" }).profile;
    const form = profileForm({ ...(readProfile(profileForm()).profile as PatientProfile), ...stored });
    expect(form).toMatchObject({ leadSource: "GOOGLE", cpf: "111.444.777-35", postalCode: "60000-000", guardianPhone: "(85) 90000-0009", addressCity: "Fortaleza", email: "" });
    expect(readProfile(form).profile).toMatchObject(stored);
  });
});

describe("formatAddress", () => {
  const empty = { postalCode: null, addressStreet: null, addressNumber: null, addressComplement: null, addressDistrict: null, addressCity: null, addressState: null };

  it("reads as an envelope, with what there is", () => {
    expect(formatAddress({ postalCode: "60000000", addressStreet: "Rua Exemplo", addressNumber: "77", addressComplement: "Ap. 101", addressDistrict: "Centro", addressCity: "Fortaleza", addressState: "CE" })).toBe(
      "Rua Exemplo, 77, Ap. 101 · Centro · Fortaleza/CE · CEP 60000-000",
    );
    expect(formatAddress({ ...empty, addressCity: "Fortaleza" })).toBe("Fortaleza");
    expect(formatAddress({ ...empty, addressState: "CE" })).toBe("CE");
    expect(formatAddress(empty)).toBe("");
  });
});
