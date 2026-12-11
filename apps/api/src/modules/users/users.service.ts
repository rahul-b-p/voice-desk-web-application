import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'crypto';
import { Repository } from 'typeorm';
import { AcceptInviteDto, InviteUserDto } from './dto/user.dto';
import { User, UserRole, UserStatus } from './entities/user.entity';

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly usersRepo: Repository<User>) {}

  async listByTenant(tenantId: string): Promise<Omit<User, 'passwordHash' | 'inviteTokenHash'>[]> {
    const users = await this.usersRepo.find({
      where: { tenantId },
      order: { createdAt: 'DESC' },
    });
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    return users.map(({ passwordHash: _p, inviteTokenHash: _i, ...safe }) => safe);
  }

  async inviteUser(
    tenantId: string,
    dto: InviteUserDto,
  ): Promise<{ userId: string; email: string; role: UserRole; inviteToken: string }> {
    if (dto.role === UserRole.SUPER_ADMIN) {
      throw new BadRequestException('Cannot invite a Super Admin to a tenant');
    }

    const email = dto.email.toLowerCase().trim();
    const existing = await this.usersRepo.findOne({ where: { tenantId, email } });
    if (existing) {
      throw new ConflictException('User already exists in this tenant');
    }

    const rawToken = randomBytes(32).toString('hex');
    const inviteTokenHash = createHash('sha256').update(rawToken).digest('hex');
    const inviteExpiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);

    const user = this.usersRepo.create({
      tenantId,
      email,
      fullName: dto.fullName.trim(),
      role: dto.role,
      status: UserStatus.INVITED,
      inviteTokenHash,
      inviteExpiresAt,
    });
    const saved = await this.usersRepo.save(user);

    return {
      userId: saved.id,
      email: saved.email,
      role: saved.role,
      inviteToken: rawToken,
    };
  }

  async acceptInvite(dto: AcceptInviteDto): Promise<{ id: string; email: string; status: UserStatus }> {
    const inviteTokenHash = createHash('sha256').update(dto.token).digest('hex');
    const user = await this.usersRepo.findOne({ where: { inviteTokenHash } });

    if (!user || user.status !== UserStatus.INVITED) {
      throw new BadRequestException('Invalid invite token');
    }

    if (!user.inviteExpiresAt || user.inviteExpiresAt.getTime() < Date.now()) {
      throw new BadRequestException('Invite token has expired');
    }

    user.passwordHash = await argon2.hash(dto.password);
    user.status = UserStatus.ACTIVE;
    user.inviteTokenHash = null;
    user.inviteExpiresAt = null;
    const saved = await this.usersRepo.save(user);

    return { id: saved.id, email: saved.email, status: saved.status };
  }

  async updateRole(tenantId: string, userId: string, role: UserRole): Promise<{ id: string; role: UserRole }> {
    if (role === UserRole.SUPER_ADMIN) {
      throw new BadRequestException('Cannot assign Super Admin role within a tenant');
    }
    const user = await this.usersRepo.findOne({ where: { id: userId, tenantId } });
    if (!user) {
      throw new NotFoundException('User not found in tenant');
    }
    user.role = role;
    const saved = await this.usersRepo.save(user);
    return { id: saved.id, role: saved.role };
  }

  async updateStatus(
    tenantId: string,
    userId: string,
    status: UserStatus,
  ): Promise<{ id: string; status: UserStatus }> {
    const user = await this.usersRepo.findOne({ where: { id: userId, tenantId } });
    if (!user) {
      throw new NotFoundException('User not found in tenant');
    }
    user.status = status;
    const saved = await this.usersRepo.save(user);
    return { id: saved.id, status: saved.status };
  }
}
