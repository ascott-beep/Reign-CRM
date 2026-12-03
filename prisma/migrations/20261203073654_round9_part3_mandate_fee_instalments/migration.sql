-- CreateTable
CREATE TABLE "MandateFeeInstalment" (
    "id" TEXT NOT NULL,
    "mandateId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "invoicedAt" TIMESTAMP(3),
    "dueDate" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MandateFeeInstalment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MandateFeeInstalment_mandateId_idx" ON "MandateFeeInstalment"("mandateId");

-- AddForeignKey
ALTER TABLE "MandateFeeInstalment" ADD CONSTRAINT "MandateFeeInstalment_mandateId_fkey" FOREIGN KEY ("mandateId") REFERENCES "Mandate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
