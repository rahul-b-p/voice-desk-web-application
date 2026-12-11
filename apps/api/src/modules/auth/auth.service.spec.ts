import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { DataSource } from 'typeorm';
import { Tenant } from '../tenants/entities/tenant.entity';
import { User, UserRole, UserStatus } from '../users/entities/user.entity';
import { AuthService } from './auth.service';
import { RefreshToken } from './entities/refresh-token.entity';

describe('AuthService', () => {
  let service: AuthService;
  const usersRepo = { findOne: jest.fn() };
  const tenantsRepo = { findOne: jest.fn() };
  const refreshRepo = { findOne: jest.fn(), createQueryBuilder: jest.fn() };
  const jwtService = {
    signAsync: jest.fn().mockResolvedValue('signed-jwt'),
    verify: jest.fn(),
  };
  const dataSource = {
    transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: DataSource, useValue: dataSource },
        { provide: getRepositoryToken(User), useValue: usersRepo },
        { provide: getRepositoryToken(Tenant), useValue: tenantsRepo },
        { provide: getRepositoryToken(RefreshToken), useValue: refreshRepo },
        { provide: JwtService, useValue: jwtService },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((_k: string, d?: string) => d ?? '15m'),
            getOrThrow: jest.fn().mockReturnValue('super-secret-key-for-testing'),
          },
        },
      ],
    }).compile();

    service = module.get(AuthService);
  });

  it('rejects duplicate tenant slug on register', async () => {
    tenantsRepo.findOne.mockResolvedValue({ id: 't1', slug: 'acme' });

    await expect(
      service.register({
        tenantName: 'Acme',
        tenantSlug: 'acme',
        fullName: 'Admin',
        email: 'admin@acme.com',
        password: 'Password123!',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects invalid password on login', async () => {
    tenantsRepo.findOne.mockResolvedValue({ id: 't1', slug: 'acme' });
    const hash = await argon2.hash('CorrectPass123!');
    usersRepo.findOne.mockResolvedValue({
      id: 'u1',
      tenantId: 't1',
      email: 'admin@acme.com',
      passwordHash: hash,
      role: UserRole.TENANT_ADMIN,
      status: UserStatus.ACTIVE,
    });

    await expect(
      service.login({
        tenantSlug: 'acme',
        email: 'admin@acme.com',
        password: 'WrongPassword!',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
