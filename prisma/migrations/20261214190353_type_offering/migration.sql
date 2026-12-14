-- CreateTable
CREATE TABLE "AppointmentTypeProfessional" (
    "id" UUID NOT NULL,
    "practiceId" UUID NOT NULL,
    "appointmentTypeId" UUID NOT NULL,
    "professionalId" UUID NOT NULL,

    CONSTRAINT "AppointmentTypeProfessional_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppointmentTypeLocation" (
    "id" UUID NOT NULL,
    "practiceId" UUID NOT NULL,
    "appointmentTypeId" UUID NOT NULL,
    "locationId" UUID NOT NULL,

    CONSTRAINT "AppointmentTypeLocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AppointmentTypeProfessional_professionalId_idx" ON "AppointmentTypeProfessional"("professionalId");

-- CreateIndex
CREATE UNIQUE INDEX "AppointmentTypeProfessional_id_practiceId_key" ON "AppointmentTypeProfessional"("id", "practiceId");

-- CreateIndex
CREATE UNIQUE INDEX "AppointmentTypeProfessional_appointmentTypeId_professionalI_key" ON "AppointmentTypeProfessional"("appointmentTypeId", "professionalId");

-- CreateIndex
CREATE INDEX "AppointmentTypeLocation_locationId_idx" ON "AppointmentTypeLocation"("locationId");

-- CreateIndex
CREATE UNIQUE INDEX "AppointmentTypeLocation_id_practiceId_key" ON "AppointmentTypeLocation"("id", "practiceId");

-- CreateIndex
CREATE UNIQUE INDEX "AppointmentTypeLocation_appointmentTypeId_locationId_key" ON "AppointmentTypeLocation"("appointmentTypeId", "locationId");

-- AddForeignKey
ALTER TABLE "AppointmentTypeProfessional" ADD CONSTRAINT "AppointmentTypeProfessional_practiceId_fkey" FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentTypeProfessional" ADD CONSTRAINT "AppointmentTypeProfessional_appointmentTypeId_practiceId_fkey" FOREIGN KEY ("appointmentTypeId", "practiceId") REFERENCES "AppointmentType"("id", "practiceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentTypeProfessional" ADD CONSTRAINT "AppointmentTypeProfessional_professionalId_practiceId_fkey" FOREIGN KEY ("professionalId", "practiceId") REFERENCES "Professional"("id", "practiceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentTypeLocation" ADD CONSTRAINT "AppointmentTypeLocation_practiceId_fkey" FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentTypeLocation" ADD CONSTRAINT "AppointmentTypeLocation_appointmentTypeId_practiceId_fkey" FOREIGN KEY ("appointmentTypeId", "practiceId") REFERENCES "AppointmentType"("id", "practiceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentTypeLocation" ADD CONSTRAINT "AppointmentTypeLocation_locationId_practiceId_fkey" FOREIGN KEY ("locationId", "practiceId") REFERENCES "Location"("id", "practiceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- The practice of a row never changes (D-30).
CREATE TRIGGER "AppointmentTypeProfessional_practice_immutable"
  BEFORE UPDATE OF "practiceId" ON "AppointmentTypeProfessional"
  FOR EACH ROW EXECUTE FUNCTION forbid_practice_change();

CREATE TRIGGER "AppointmentTypeLocation_practice_immutable"
  BEFORE UPDATE OF "practiceId" ON "AppointmentTypeLocation"
  FOR EACH ROW EXECUTE FUNCTION forbid_practice_change();

-- Until now every professional offered every type, at every location (D-110). The
-- types that exist keep that, deactivated professionals and locations included, so
-- reactivating one brings its types back. The manager narrows it on the type's form.
INSERT INTO "AppointmentTypeProfessional" ("id", "practiceId", "appointmentTypeId", "professionalId")
SELECT gen_random_uuid(), t."practiceId", t."id", p."id"
FROM "AppointmentType" t
JOIN "Professional" p ON p."practiceId" = t."practiceId";

INSERT INTO "AppointmentTypeLocation" ("id", "practiceId", "appointmentTypeId", "locationId")
SELECT gen_random_uuid(), t."practiceId", t."id", l."id"
FROM "AppointmentType" t
JOIN "Location" l ON l."practiceId" = t."practiceId";
