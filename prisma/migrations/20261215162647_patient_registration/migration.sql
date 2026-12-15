-- The patient's registration for the practice's relationship with them (D-115): every
-- column is optional, so the version on air goes on working while this one deploys.

-- AlterEnum. More than one value in a transaction needs PostgreSQL 12, and none is used here.
ALTER TYPE "LeadSource" ADD VALUE 'GOOGLE';
ALTER TYPE "LeadSource" ADD VALUE 'DOCTOR_REFERRAL';
ALTER TYPE "LeadSource" ADD VALUE 'INSURANCE';
ALTER TYPE "LeadSource" ADD VALUE 'WALK_IN';

-- AlterTable
ALTER TABLE "Patient" ADD COLUMN     "addressCity" TEXT,
ADD COLUMN     "addressComplement" TEXT,
ADD COLUMN     "addressDistrict" TEXT,
ADD COLUMN     "addressNumber" TEXT,
ADD COLUMN     "addressState" TEXT,
ADD COLUMN     "addressStreet" TEXT,
ADD COLUMN     "cpf" TEXT,
ADD COLUMN     "email" TEXT,
ADD COLUMN     "guardianName" TEXT,
ADD COLUMN     "guardianPhone" TEXT,
ADD COLUMN     "guardianRelationship" TEXT,
ADD COLUMN     "leadSource" "LeadSource",
ADD COLUMN     "occupation" TEXT,
ADD COLUMN     "postalCode" TEXT,
ADD COLUMN     "referredBy" TEXT;
