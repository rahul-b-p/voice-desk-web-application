import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { createHash, randomUUID } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import {
  ChecklistFieldType,
  ChecklistTemplate,
} from '../checklists/entities/checklist-template.entity';
import { Tenant, TenantPlan } from '../tenants/entities/tenant.entity';
import { User, UserRole, UserStatus } from '../users/entities/user.entity';
import { LoginDto, RegisterDto } from './dto/auth.dto';
import { RefreshToken } from './entities/refresh-token.entity';
import { JwtPayload } from './strategies/jwt.strategy';

export interface AuthTokensResponse {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    tenantId: string | null;
    email: string;
    fullName: string;
    role: UserRole;
  };
}

interface RefreshJwtPayload {
  sub: string;
  tokenId: string;
  familyId: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(User) private readonly usersRepo: Repository<User>,
    @InjectRepository(Tenant) private readonly tenantsRepo: Repository<Tenant>,
    @InjectRepository(RefreshToken) private readonly refreshRepo: Repository<RefreshToken>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthTokensResponse> {
    const existingTenant = await this.tenantsRepo.findOne({ where: { slug: dto.tenantSlug } });
    if (existingTenant) {
      throw new ConflictException('Tenant slug is already registered');
    }

    const passwordHash = await argon2.hash(dto.password);

    const { tenant, user } = await this.dataSource.transaction(async (manager) => {
      const createdTenant = manager.create(Tenant, {
        name: dto.tenantName.trim(),
        slug: dto.tenantSlug.toLowerCase(),
        plan: TenantPlan.FREE,
        settingsJson: {},
      });
      await manager.save(createdTenant);

      const createdUser = manager.create(User, {
        tenantId: createdTenant.id,
        email: dto.email.toLowerCase().trim(),
        fullName: dto.fullName.trim(),
        passwordHash,
        role: UserRole.TENANT_ADMIN,
        status: UserStatus.ACTIVE,
      });
      await manager.save(createdUser);

      const defaultTemplate = manager.create(ChecklistTemplate, {
        tenantId: createdTenant.id,
        templateGroupId: randomUUID(),
        name: 'Customer Support Quality Audit',
        version: 1,
        isActive: true,
        schemaJson: [
          {
            id: 'greeting_used',
            label: 'Did the agent greet the customer politely?',
            type: ChecklistFieldType.YES_NO,
            required: true,
            expectedBoolean: true,
          },
          {
            id: 'issue_resolved',
            label: 'Was the core issue resolved or escalated with an SLA?',
            type: ChecklistFieldType.YES_NO,
            required: true,
            expectedBoolean: true,
          },
          {
            id: 'call_quality_rating',
            label: 'Overall call handling quality (1-5)',
            type: ChecklistFieldType.RATING,
            required: true,
            minRatingPass: 3,
          },
          {
            id: 'auditor_notes',
            label: 'Auditor notes',
            type: ChecklistFieldType.TEXT,
            required: false,
          },
        ],
      });
      await manager.save(defaultTemplate);

      return { tenant: createdTenant, user: createdUser };
    });

    return this.issueTokenPair(user, tenant.id);
  }

  async login(dto: LoginDto): Promise<AuthTokensResponse> {
    const tenant = await this.tenantsRepo.findOne({
      where: { slug: dto.tenantSlug.toLowerCase().trim() },
    });
    if (!tenant) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const user = await this.usersRepo.findOne({
      where: {
        tenantId: tenant.id,
        email: dto.email.toLowerCase().trim(),
      },
    });

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException('User account is not active');
    }

    const validPassword = await argon2.verify(user.passwordHash, dto.password);
    if (!validPassword) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return this.issueTokenPair(user, user.tenantId);
  }

  async refresh(rawRefreshToken: string): Promise<AuthTokensResponse> {
    const decoded = this.verifyRefreshJwt(rawRefreshToken);

    const stored = await this.refreshRepo.findOne({
      where: { id: decoded.tokenId, userId: decoded.sub },
    });

    if (!stored) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Reuse detection: if an already-revoked token is presented, revoke entire family
    if (stored.revokedAt) {
      await this.refreshRepo
        .createQueryBuilder()
        .update(RefreshToken)
        .set({ revokedAt: new Date() })
        .where('family_id = :familyId AND revoked_at IS NULL', { familyId: stored.familyId })
        .execute();
      throw new UnauthorizedException('Refresh token reuse detected');
    }

    if (stored.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('Refresh token expired');
    }

    const incomingHash = this.hashToken(rawRefreshToken);
    if (incomingHash !== stored.tokenHash) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.usersRepo.findOne({ where: { id: stored.userId } });
    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('User unavailable');
    }

    const nextPair = await this.issueTokenPair(user, user.tenantId, stored.familyId, stored.id);
    return nextPair;
  }

  async logout(rawRefreshToken: string): Promise<{ success: true }> {
    try {
      const decoded = this.verifyRefreshJwt(rawRefreshToken);
      await this.refreshRepo
        .createQueryBuilder()
        .update(RefreshToken)
        .set({ revokedAt: new Date() })
        .where('id = :id AND user_id = :userId AND revoked_at IS NULL', {
          id: decoded.tokenId,
          userId: decoded.sub,
        })
        .execute();
    } catch {
      // Idempotent logout
    }
    return { success: true };
  }

  private verifyRefreshJwt(token: string): RefreshJwtPayload {
    try {
      return this.jwtService.verify<RefreshJwtPayload>(token, {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
  }

  private async issueTokenPair(
    user: User,
    tenantId: string | null,
    existingFamilyId?: string,
    previousTokenId?: string,
  ): Promise<AuthTokensResponse> {
    const accessPayload: JwtPayload = {
      sub: user.id,
      tenantId,
      email: user.email,
      role: user.role,
    };

    const accessToken = await this.jwtService.signAsync(accessPayload, {
      secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: this.configService.get<string>('JWT_ACCESS_EXPIRES_IN', '15m'),
    });

    const tokenId = randomUUID();
    const familyId = existingFamilyId ?? randomUUID();
    const refreshExpiresIn = this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '7d');

    const refreshToken = await this.jwtService.signAsync(
      { sub: user.id, tokenId, familyId },
      {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
        expiresIn: refreshExpiresIn,
      },
    );

    const expiresAt = new Date(Date.now() + this.parseDurationMs(refreshExpiresIn));

    await this.dataSource.transaction(async (manager) => {
      if (previousTokenId) {
        await manager.update(
          RefreshToken,
          { id: previousTokenId },
          { revokedAt: new Date(), replacedByTokenId: tokenId },
        );
      }

      const entity = manager.create(RefreshToken, {
        id: tokenId,
        userId: user.id,
        familyId,
        tokenHash: this.hashToken(refreshToken),
        expiresAt,
      });
      await manager.save(entity);
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        tenantId: user.tenantId,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
      },
    };
  }

  private hashToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  private parseDurationMs(value: string): number {
    const match = /^(\d+)([smhd])$/.exec(value.trim());
    if (!match) return 7 * 24 * 60 * 60 * 1000;
    const amount = Number(match[1]);
    const unit = match[2];
    const multipliers: Record<string, number> = {
      s: 1000,
      m: 60 * 1000,
      h: 60 * 60 * 1000,
      d: 24 * 60 * 60 * 1000,
    };
    return amount * multipliers[unit];
  }
}
