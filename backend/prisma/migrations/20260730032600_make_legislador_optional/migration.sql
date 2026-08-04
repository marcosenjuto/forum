-- DropForeignKey
ALTER TABLE "intervenciones" DROP CONSTRAINT "intervenciones_legisladorId_fkey";

-- AlterTable
ALTER TABLE "intervenciones" ADD COLUMN     "nombreSpeaker" VARCHAR(200),
ALTER COLUMN "legisladorId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "intervenciones" ADD CONSTRAINT "intervenciones_legisladorId_fkey" FOREIGN KEY ("legisladorId") REFERENCES "legisladores"("id") ON DELETE SET NULL ON UPDATE CASCADE;
