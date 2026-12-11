import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateTenantDto, UpdateTenantDto } from './dto/tenant.dto';
import { Tenant, TenantPlan } from './entities/tenant.entity';

@Injectable()
export class TenantsService {
  constructor(@InjectRepository(Tenant) private readonly tenantsRepo: Repository<Tenant>) {}

  async findAll(): Promise<Tenant[]> {
    return this.tenantsRepo.find({ order: { createdAt: 'DESC' } });
  }

  async findById(id: string): Promise<Tenant> {
    const tenant = await this.tenantsRepo.findOne({ where: { id } });
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }
    return tenant;
  }

  async create(dto: CreateTenantDto): Promise<Tenant> {
    const existing = await this.tenantsRepo.findOne({ where: { slug: dto.slug.toLowerCase() } });
    if (existing) {
      throw new ConflictException('Tenant slug already exists');
    }

    const tenant = this.tenantsRepo.create({
      name: dto.name.trim(),
      slug: dto.slug.toLowerCase(),
      plan: dto.plan ?? TenantPlan.FREE,
      settingsJson: {},
    });
    return this.tenantsRepo.save(tenant);
  }

  async update(id: string, dto: UpdateTenantDto): Promise<Tenant> {
    const tenant = await this.findById(id);
    if (dto.name !== undefined) {
      tenant.name = dto.name.trim();
    }
    if (dto.settingsJson !== undefined) {
      tenant.settingsJson = { ...tenant.settingsJson, ...dto.settingsJson };
    }
    return this.tenantsRepo.save(tenant);
  }
}
