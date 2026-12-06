import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, type JwtFromRequestFunction } from 'passport-jwt';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import {
  ACCESS_COOKIE_NAME,
  getJwtSecret,
  JWT_AUDIENCE,
  JWT_ISSUER,
} from './jwt.config';
import type { AuthenticatedUser } from './roles.decorator';

interface JwtPayload {
  sub?: string;
  email?: string;
}

const cookieExtractor: JwtFromRequestFunction = (request: Request) => {
  const cookies = request.cookies as Record<string, unknown> | undefined;
  const token = cookies?.[ACCESS_COOKIE_NAME];
  return typeof token === 'string' ? token : null;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: cookieExtractor,
      ignoreExpiration: false,
      secretOrKey: getJwtSecret(),
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    if (!payload.sub) {
      throw new UnauthorizedException('The session is invalid or expired.');
    }

    const user = await this.prisma.executeWithRetry(() =>
      this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          municipalityCode: true,
          cipcNumber: true,
          saIdNumber: true,
          isActive: true,
        },
      }),
    );

    if (!user || !user.isActive) {
      throw new UnauthorizedException('The session is invalid or expired.');
    }

    const persalMatch = user.saIdNumber
      ? await this.prisma.executeWithRetry(() =>
          this.prisma.persalEmployee.findUnique({
            where: { saIdNumber: user.saIdNumber as string },
            select: { id: true },
          }),
        )
      : null;

    return {
      id: user.id,
      sub: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      municipalityCode: user.municipalityCode,
      cipcNumber: user.cipcNumber,
      persalCleared: persalMatch === null,
    };
  }
}
