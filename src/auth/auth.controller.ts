import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import { Public } from './decorators/public.decorator';
import { CurrentUser, type AuthenticatedUser } from './roles.decorator';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  login(
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('A JSON request body is required.');
    }
    const input = body as Record<string, unknown>;
    if (
      typeof input.email !== 'string' ||
      input.email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email) ||
      typeof input.password !== 'string' ||
      input.password.length < 1 ||
      Buffer.byteLength(input.password, 'utf8') > 72
    ) {
      throw new BadRequestException('A valid email and password are required.');
    }

    return this.authService.login(input.email, input.password, response);
  }

  @Post('logout')
  logout(@Res({ passthrough: true }) response: Response) {
    return this.authService.logout(response);
  }

  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.currentSession(user);
  }
}
