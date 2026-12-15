-- The patient's date of birth (D-114). The trigger keeps "birthdayKey" = month * 100 + day,
-- as patient_search_name does for the search, so the birthdays report reads an index.

-- AlterTable
ALTER TABLE "Patient" ADD COLUMN     "birthDate" DATE,
ADD COLUMN     "birthdayKey" SMALLINT;

-- CreateIndex
CREATE INDEX "Patient_practiceId_birthdayKey_idx" ON "Patient"("practiceId", "birthdayKey");

CREATE FUNCTION patient_birthday_key() RETURNS trigger AS $$
BEGIN
  NEW."birthdayKey" := EXTRACT(MONTH FROM NEW."birthDate") * 100 + EXTRACT(DAY FROM NEW."birthDate");
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER patient_birthday_key
  BEFORE INSERT OR UPDATE OF "birthDate", "birthdayKey" ON "Patient"
  FOR EACH ROW EXECUTE FUNCTION patient_birthday_key();
