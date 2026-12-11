import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';
import { Category } from './entities/category.entity';

@Injectable()
export class CategoriesService {
  constructor(
    @InjectRepository(Category) private readonly categoriesRepo: Repository<Category>,
    @InjectRepository(User) private readonly usersRepo: Repository<User>,
  ) {}

  async list(tenantId: string): Promise<Category[]> {
    return this.categoriesRepo.find({
      where: { tenantId },
      order: { name: 'ASC' },
    });
  }

  async create(tenantId: string, dto: CreateCategoryDto): Promise<Category> {
    const name = dto.name.trim();
    const existing = await this.categoriesRepo.findOne({ where: { tenantId, name } });
    if (existing) {
      throw new ConflictException('Category already exists in this tenant');
    }

    if (dto.defaultAssigneeId) {
      await this.ensureUserInTenant(tenantId, dto.defaultAssigneeId);
    }

    const category = this.categoriesRepo.create({
      tenantId,
      name,
      defaultAssigneeId: dto.defaultAssigneeId ?? null,
    });
    return this.categoriesRepo.save(category);
  }

  async update(tenantId: string, categoryId: string, dto: UpdateCategoryDto): Promise<Category> {
    const category = await this.categoriesRepo.findOne({ where: { id: categoryId, tenantId } });
    if (!category) {
      throw new NotFoundException('Category not found');
    }

    if (dto.name !== undefined) {
      const nextName = dto.name.trim();
      const dup = await this.categoriesRepo.findOne({ where: { tenantId, name: nextName } });
      if (dup && dup.id !== category.id) {
        throw new ConflictException('Category name already exists');
      }
      category.name = nextName;
    }

    if (dto.defaultAssigneeId !== undefined) {
      if (dto.defaultAssigneeId !== null) {
        await this.ensureUserInTenant(tenantId, dto.defaultAssigneeId);
      }
      category.defaultAssigneeId = dto.defaultAssigneeId;
    }

    return this.categoriesRepo.save(category);
  }

  async remove(tenantId: string, categoryId: string): Promise<{ deleted: true }> {
    const result = await this.categoriesRepo.delete({ id: categoryId, tenantId });
    if (!result.affected) {
      throw new NotFoundException('Category not found');
    }
    return { deleted: true };
  }

  private async ensureUserInTenant(tenantId: string, userId: string): Promise<void> {
    const user = await this.usersRepo.findOne({ where: { id: userId, tenantId } });
    if (!user) {
      throw new BadRequestException('Default assignee does not belong to this tenant');
    }
  }
}
