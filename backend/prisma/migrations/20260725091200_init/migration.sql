-- CreateEnum
CREATE TYPE "ValorVoto" AS ENUM ('AFIRMATIVO', 'NEGATIVO', 'ABSTENCION', 'AUSENTE', 'PRESIDENTE');

-- CreateEnum
CREATE TYPE "Rol" AS ENUM ('USER', 'ADMIN');

-- CreateEnum
CREATE TYPE "Camara" AS ENUM ('DIPUTADOS', 'SENADORES');

-- CreateTable
CREATE TABLE "provincias" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "codigo" VARCHAR(10) NOT NULL,

    CONSTRAINT "provincias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bloques" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "color" VARCHAR(7) NOT NULL,
    "camara" "Camara" NOT NULL DEFAULT 'DIPUTADOS',

    CONSTRAINT "bloques_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "legisladores" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(150) NOT NULL,
    "apellido" VARCHAR(150) NOT NULL,
    "fotoUrl" VARCHAR(500),
    "provinciaId" INTEGER NOT NULL,
    "bloqueId" INTEGER NOT NULL,
    "camara" "Camara" NOT NULL DEFAULT 'DIPUTADOS',
    "fechaInicio" DATE NOT NULL,
    "fechaFin" DATE,
    "email" VARCHAR(255),
    "externoId" VARCHAR(100),

    CONSTRAINT "legisladores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leyes" (
    "id" SERIAL NOT NULL,
    "titulo" TEXT NOT NULL,
    "fecha" DATE NOT NULL,
    "anio" INTEGER NOT NULL,
    "camara" "Camara" NOT NULL DEFAULT 'DIPUTADOS',
    "tipo" VARCHAR(50),
    "resultado" VARCHAR(50),
    "expediente" VARCHAR(100),
    "sesionId" INTEGER,
    "votosAfirmativos" INTEGER NOT NULL DEFAULT 0,
    "votosNegativos" INTEGER NOT NULL DEFAULT 0,
    "abstenciones" INTEGER NOT NULL DEFAULT 0,
    "ausentes" INTEGER NOT NULL DEFAULT 0,
    "externoId" VARCHAR(100),

    CONSTRAINT "leyes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "votos" (
    "id" SERIAL NOT NULL,
    "legisladorId" INTEGER NOT NULL,
    "leyId" INTEGER NOT NULL,
    "valor" "ValorVoto" NOT NULL,

    CONSTRAINT "votos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sesiones" (
    "id" SERIAL NOT NULL,
    "fecha" DATE NOT NULL,
    "camara" "Camara" NOT NULL DEFAULT 'DIPUTADOS',
    "tipo" VARCHAR(50),
    "periodo" INTEGER NOT NULL,
    "externoId" VARCHAR(100),

    CONSTRAINT "sesiones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuarios" (
    "id" SERIAL NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "rol" "Rol" NOT NULL DEFAULT 'USER',
    "refreshToken" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "favoritos" (
    "id" SERIAL NOT NULL,
    "usuarioId" INTEGER NOT NULL,
    "legisladorId" INTEGER,
    "leyId" INTEGER,
    "tipo" VARCHAR(20) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "favoritos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "provincias_nombre_key" ON "provincias"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "provincias_codigo_key" ON "provincias"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "bloques_nombre_camara_key" ON "bloques"("nombre", "camara");

-- CreateIndex
CREATE UNIQUE INDEX "legisladores_externoId_key" ON "legisladores"("externoId");

-- CreateIndex
CREATE INDEX "legisladores_provinciaId_idx" ON "legisladores"("provinciaId");

-- CreateIndex
CREATE INDEX "legisladores_bloqueId_idx" ON "legisladores"("bloqueId");

-- CreateIndex
CREATE INDEX "legisladores_apellido_nombre_idx" ON "legisladores"("apellido", "nombre");

-- CreateIndex
CREATE INDEX "legisladores_camara_idx" ON "legisladores"("camara");

-- CreateIndex
CREATE UNIQUE INDEX "leyes_externoId_key" ON "leyes"("externoId");

-- CreateIndex
CREATE INDEX "leyes_anio_idx" ON "leyes"("anio");

-- CreateIndex
CREATE INDEX "leyes_camara_idx" ON "leyes"("camara");

-- CreateIndex
CREATE INDEX "leyes_tipo_idx" ON "leyes"("tipo");

-- CreateIndex
CREATE INDEX "leyes_fecha_idx" ON "leyes"("fecha");

-- CreateIndex
CREATE INDEX "votos_leyId_idx" ON "votos"("leyId");

-- CreateIndex
CREATE INDEX "votos_legisladorId_idx" ON "votos"("legisladorId");

-- CreateIndex
CREATE UNIQUE INDEX "votos_legisladorId_leyId_key" ON "votos"("legisladorId", "leyId");

-- CreateIndex
CREATE UNIQUE INDEX "sesiones_externoId_key" ON "sesiones"("externoId");

-- CreateIndex
CREATE INDEX "sesiones_camara_periodo_idx" ON "sesiones"("camara", "periodo");

-- CreateIndex
CREATE INDEX "sesiones_fecha_idx" ON "sesiones"("fecha");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_email_key" ON "usuarios"("email");

-- CreateIndex
CREATE INDEX "favoritos_usuarioId_idx" ON "favoritos"("usuarioId");

-- CreateIndex
CREATE UNIQUE INDEX "favoritos_usuarioId_legisladorId_leyId_key" ON "favoritos"("usuarioId", "legisladorId", "leyId");

-- AddForeignKey
ALTER TABLE "legisladores" ADD CONSTRAINT "legisladores_provinciaId_fkey" FOREIGN KEY ("provinciaId") REFERENCES "provincias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legisladores" ADD CONSTRAINT "legisladores_bloqueId_fkey" FOREIGN KEY ("bloqueId") REFERENCES "bloques"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leyes" ADD CONSTRAINT "leyes_sesionId_fkey" FOREIGN KEY ("sesionId") REFERENCES "sesiones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "votos" ADD CONSTRAINT "votos_legisladorId_fkey" FOREIGN KEY ("legisladorId") REFERENCES "legisladores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "votos" ADD CONSTRAINT "votos_leyId_fkey" FOREIGN KEY ("leyId") REFERENCES "leyes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favoritos" ADD CONSTRAINT "favoritos_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favoritos" ADD CONSTRAINT "favoritos_legisladorId_fkey" FOREIGN KEY ("legisladorId") REFERENCES "legisladores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favoritos" ADD CONSTRAINT "favoritos_leyId_fkey" FOREIGN KEY ("leyId") REFERENCES "leyes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
