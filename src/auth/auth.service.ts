import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare } from 'bcryptjs';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import {
  ACCESS_COOKIE_NAME,
  ACCESS_TOKEN_TTL_SECONDS,
  JWT_AUDIENCE,
  JWT_ISSUER,
} from './jwt.config';
import type { AuthenticatedUser } from './roles.decorator';

export interface SessionView {
  id: string;
  email: string;
  fullName: string;
  role: AuthenticatedUser['role'];
  municipalityCode: string | null;
  cipcNumber: string | null;
  persalCleared: boolean;
}

function toSessionView(user: AuthenticatedUser): SessionView {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    municipalityCode: user.municipalityCode,
    cipcNumber: user.cipcNumber,
    persalCleared: user.persalCleared,
  };
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'strict' as const,
    path: '/',
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login(
    email: string,
    password: string,
    response: Response,
  ): Promise<SessionView> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.executeWithRetry(() =>
      this.prisma.user.findUnique({
        where: { email: normalizedEmail },
        select: {
          id: true,
          email: true,
          passwordHash: true,
          fullName: true,
          role: true,
          municipalityCode: true,
          cipcNumber: true,
          saIdNumber: true,
          isActive: true,
        },
      }),
    );

    const passwordMatches =
      user?.passwordHash !== null && user?.passwordHash !== undefined
        ? await compare(password, user.passwordHash)
        : false;
    if (!user || !user.isActive || !passwordMatches) {
      throw new UnauthorizedException('Email or password is incorrect.');
    }

    const persalMatch = user.saIdNumber
      ? await this.prisma.executeWithRetry(() =>
          this.prisma.persalEmployee.findUnique({
            where: { saIdNumber: user.saIdNumber as string },
            select: { id: true },
          }),
        )
      : null;
    const persalCleared = persalMatch === null;
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      municipalityCode: user.municipalityCode,
      persalCleared,
    };
    const token = await this.jwt.signAsync(payload, {
      audience: JWT_AUDIENCE,
      issuer: JWT_ISSUER,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    });

    response.cookie(ACCESS_COOKIE_NAME, token, {
      ...cookieOptions(),
      maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
    });

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      municipalityCode: user.municipalityCode,
      cipcNumber: user.cipcNumber,
      persalCleared,
    };
  }

  logout(response: Response): { loggedOut: true } {
    response.clearCookie(ACCESS_COOKIE_NAME, cookieOptions());
    return { loggedOut: true };
  }

  currentSession(user: AuthenticatedUser): SessionView {
    return toSessionView(user);
  }
}
