-- Primeiros passos (D-112): who closed the list, in which practice.

-- CreateTable
CREATE TABLE "FirstStepsDismissal" (
    "id" UUID NOT NULL,
    "practiceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "dismissedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FirstStepsDismissal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FirstStepsDismissal_id_practiceId_key" ON "FirstStepsDismissal"("id", "practiceId");

-- CreateIndex
CREATE UNIQUE INDEX "FirstStepsDismissal_practiceId_userId_key" ON "FirstStepsDismissal"("practiceId", "userId");

-- AddForeignKey
ALTER TABLE "FirstStepsDismissal" ADD CONSTRAINT "FirstStepsDismissal_practiceId_fkey" FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Practice isolation (D-30): the new practice-scoped table's practiceId never changes.
CREATE TRIGGER "FirstStepsDismissal_practice_immutable"
  BEFORE UPDATE OF "practiceId" ON "FirstStepsDismissal"
  FOR EACH ROW EXECUTE FUNCTION forbid_practice_change();
