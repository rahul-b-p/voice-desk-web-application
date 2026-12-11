import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../../modules/users/entities/user.entity';
import { TenantGuard } from './tenant.guard';

describe('TenantGuard', () => {
  let guard: TenantGuard;
  let reflector: jest.Mocked<Reflector>;

  const createContext = (user: unknown, params = {}, headers = {}) =>
    ({
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user, params, headers }),
      }),
    }) as never;

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) } as unknown as jest.Mocked<Reflector>;
    guard = new TenantGuard(reflector);
  });

  it('allows public routes without user', () => {
    reflector.getAllAndOverride.mockReturnValue(true);
    expect(guard.canActivate(createContext(undefined))).toBe(true);
  });

  it('allows SUPER_ADMIN without tenantId', () => {
    const ctx = createContext({ userId: '1', tenantId: null, role: UserRole.SUPER_ADMIN });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('blocks tenant mismatch in route params', () => {
    const ctx = createContext(
      { userId: '1', tenantId: 'tenant-a', role: UserRole.MANAGER },
      { tenantId: 'tenant-b' },
    );
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('allows matching tenantId', () => {
    const ctx = createContext(
      { userId: '1', tenantId: 'tenant-a', role: UserRole.MANAGER },
      { tenantId: 'tenant-a' },
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });
});
