-- CreateTable
CREATE TABLE "Farm" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" VARCHAR(80),
    "vereda" VARCHAR(80),
    "totalHectares" DECIMAL(10,2),
    "coffeeHectares" DECIMAL(10,2),
    "coffeeTrees" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Farm_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Farm_tenantId_idx" ON "Farm"("tenantId");

-- CreateIndex
CREATE INDEX "Farm_clientId_idx" ON "Farm"("clientId");

-- AddForeignKey
ALTER TABLE "Farm" ADD CONSTRAINT "Farm_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Farm" ADD CONSTRAINT "Farm_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Copia la finca que ya tuviera cada cliente antes de borrar las columnas
INSERT INTO "Farm" ("id", "tenantId", "clientId", "name", "vereda", "totalHectares", "coffeeHectares", "coffeeTrees", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "tenantId", "id", "farmName", "farmVereda", "farmTotalHectares", "farmCoffeeHectares", "coffeeTrees", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Client"
WHERE "farmName" IS NOT NULL OR "farmVereda" IS NOT NULL OR "farmTotalHectares" IS NOT NULL
   OR "farmCoffeeHectares" IS NOT NULL OR "coffeeTrees" IS NOT NULL;

-- AlterTable
ALTER TABLE "Client" DROP COLUMN "coffeeTrees",
DROP COLUMN "farmCoffeeHectares",
DROP COLUMN "farmName",
DROP COLUMN "farmTotalHectares",
DROP COLUMN "farmVereda";
