import { Injectable, UnauthorizedException, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import * as bcrypt from 'bcrypt';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(email: string, password: string, nombre: string) {
    const existing = await this.prisma.usuario.findUnique({ where: { email } });
    if (existing) throw new ConflictException('El email ya está registrado');

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await this.prisma.usuario.create({
      data: { email, passwordHash, nombre },
    });

    return this.generateTokens(user.id, user.email, user.rol);
  }

  async login(email: string, password: string) {
    const user = await this.prisma.usuario.findUnique({ where: { email } });
    if (!user) throw new UnauthorizedException('Credenciales inválidas');

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) throw new UnauthorizedException('Credenciales inválidas');

    return this.generateTokens(user.id, user.email, user.rol);
  }

  async refresh(refreshToken: string) {
    try {
      const payload = this.jwt.verify(refreshToken, {
        secret: this.config.get<string>('JWT_REFRESH_SECRET') || 'dev-refresh-secret',
      });
      const user = await this.prisma.usuario.findUnique({ where: { id: payload.sub } });
      if (!user || user.refreshToken !== refreshToken) {
        throw new UnauthorizedException('Refresh token inválido');
      }
      return this.generateTokens(user.id, user.email, user.rol);
    } catch {
      throw new UnauthorizedException('Refresh token inválido');
    }
  }

  async logout(userId: number) {
    await this.prisma.usuario.update({
      where: { id: userId },
      data: { refreshToken: null },
    });
  }

  private async generateTokens(userId: number, email: string, rol: string) {
    const payload = { sub: userId, email, rol };

    const accessToken = this.jwt.sign(payload);
    const refreshToken = this.jwt.sign(payload, {
      secret: this.config.get<string>('JWT_REFRESH_SECRET') || 'dev-refresh-secret',
      expiresIn: this.config.get<string>('JWT_REFRESH_EXPIRATION') || '7d',
    });

    await this.prisma.usuario.update({
      where: { id: userId },
      data: { refreshToken },
    });

    return { accessToken, refreshToken, user: { id: userId, email, rol } };
  }
}