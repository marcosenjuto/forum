import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { EtlModule } from './etl/etl.module';
import { ProvinciasModule } from './provincias/provincias.module';
import { BloquesModule } from './bloques/bloques.module';
import { LegisladoresModule } from './legisladores/legisladores.module';
import { LeyesModule } from './leyes/leyes.module';
import { SesionesModule } from './sesiones/sesiones.module';
import { SearchModule } from './search/search.module';
import { AuthModule } from './auth/auth.module';
import { FavoritosModule } from './favoritos/favoritos.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    PrismaModule,
    EtlModule,
    ProvinciasModule,
    BloquesModule,
    LegisladoresModule,
    LeyesModule,
    SesionesModule,
    SearchModule,
    AuthModule,
    FavoritosModule,
  ],
})
export class AppModule {}