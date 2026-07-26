import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Hardcoded seed data for Argentine provinces and common political blocks
// This ensures the app works even without CKAN data

const PROVINCIAS = [
  { nombre: 'Buenos Aires', codigo: 'AR-B' },
  { nombre: 'Catamarca', codigo: 'AR-K' },
  { nombre: 'Chaco', codigo: 'AR-H' },
  { nombre: 'Chubut', codigo: 'AR-U' },
  { nombre: 'Ciudad Autónoma de Buenos Aires', codigo: 'AR-C' },
  { nombre: 'Córdoba', codigo: 'AR-X' },
  { nombre: 'Corrientes', codigo: 'AR-W' },
  { nombre: 'Entre Ríos', codigo: 'AR-E' },
  { nombre: 'Formosa', codigo: 'AR-P' },
  { nombre: 'Jujuy', codigo: 'AR-Y' },
  { nombre: 'La Pampa', codigo: 'AR-L' },
  { nombre: 'La Rioja', codigo: 'AR-F' },
  { nombre: 'Mendoza', codigo: 'AR-M' },
  { nombre: 'Misiones', codigo: 'AR-N' },
  { nombre: 'Neuquén', codigo: 'AR-Q' },
  { nombre: 'Río Negro', codigo: 'AR-R' },
  { nombre: 'Salta', codigo: 'AR-A' },
  { nombre: 'San Juan', codigo: 'AR-J' },
  { nombre: 'San Luis', codigo: 'AR-D' },
  { nombre: 'Santa Cruz', codigo: 'AR-Z' },
  { nombre: 'Santa Fe', codigo: 'AR-S' },
  { nombre: 'Santiago del Estero', codigo: 'AR-G' },
  { nombre: 'Tierra del Fuego', codigo: 'AR-V' },
  { nombre: 'Tucumán', codigo: 'AR-T' },
];

const BLOQUES = [
  { nombre: 'Unión por la Patria', color: '#3B82F6', camara: 'DIPUTADOS' as const },
  { nombre: 'La Libertad Avanza', color: '#8B5CF6', camara: 'DIPUTADOS' as const },
  { nombre: 'PRO', color: '#F0C040', camara: 'DIPUTADOS' as const },
  { nombre: 'UCR', color: '#EF4444', camara: 'DIPUTADOS' as const },
  { nombre: 'Hacemos Coalición Federal', color: '#10B981', camara: 'DIPUTADOS' as const },
  { nombre: 'Innovación Federal', color: '#06B6D4', camara: 'DIPUTADOS' as const },
  { nombre: 'Frente de Izquierda', color: '#EC4899', camara: 'DIPUTADOS' as const },
  { nombre: 'Independencia', color: '#F97316', camara: 'DIPUTADOS' as const },
  { nombre: 'Por Santa Cruz', color: '#84CC16', camara: 'DIPUTADOS' as const },
  { nombre: 'Producción y Trabajo', color: '#78716C', camara: 'DIPUTADOS' as const },
];

async function main() {
  console.log('🌱 Seeding database...');

  // Upsert provincias
  for (const p of PROVINCIAS) {
    await prisma.provincia.upsert({
      where: { nombre: p.nombre },
      update: {},
      create: p,
    });
  }
  console.log(`✅ ${PROVINCIAS.length} provincias`);

  // Upsert bloques
  for (const b of BLOQUES) {
    await prisma.bloque.upsert({
      where: { nombre_camara: { nombre: b.nombre, camara: b.camara } },
      update: { color: b.color },
      create: b,
    });
  }
  console.log(`✅ ${BLOQUES.length} bloques`);

  // Create admin user (password: admin123)
  const bcrypt = require('bcrypt');
  const hash = await bcrypt.hash('admin123', 10);
  await prisma.usuario.upsert({
    where: { email: 'admin@forum.local' },
    update: {},
    create: {
      email: 'admin@forum.local',
      passwordHash: hash,
      nombre: 'Admin',
      rol: 'ADMIN',
    },
  });
  console.log('✅ Admin user (admin@forum.local / admin123)');

  console.log('🌱 Seed complete!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });