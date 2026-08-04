-- CreateTable
CREATE TABLE "intervenciones" (
    "id" SERIAL NOT NULL,
    "legisladorId" INTEGER NOT NULL,
    "leyId" INTEGER,
    "texto" TEXT NOT NULL,
    "pagina" INTEGER NOT NULL,
    "ordenDia" VARCHAR(50),
    "fuente" VARCHAR(200) NOT NULL,
    "externoId" VARCHAR(100),

    CONSTRAINT "intervenciones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "intervenciones_externoId_key" ON "intervenciones"("externoId");

-- CreateIndex
CREATE INDEX "intervenciones_legisladorId_idx" ON "intervenciones"("legisladorId");

-- CreateIndex
CREATE INDEX "intervenciones_leyId_idx" ON "intervenciones"("leyId");

-- CreateIndex
CREATE INDEX "intervenciones_fuente_idx" ON "intervenciones"("fuente");

-- AddForeignKey
ALTER TABLE "intervenciones" ADD CONSTRAINT "intervenciones_legisladorId_fkey" FOREIGN KEY ("legisladorId") REFERENCES "legisladores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intervenciones" ADD CONSTRAINT "intervenciones_leyId_fkey" FOREIGN KEY ("leyId") REFERENCES "leyes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
