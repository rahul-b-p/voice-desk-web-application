import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import { CreateChecklistTemplateDto, UpdateChecklistTemplateDto } from './dto/checklist.dto';
import { ChecklistTemplate } from './entities/checklist-template.entity';

@Injectable()
export class ChecklistsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(ChecklistTemplate)
    private readonly templatesRepo: Repository<ChecklistTemplate>,
  ) {}

  async listActive(tenantId: string): Promise<ChecklistTemplate[]> {
    return this.templatesRepo.find({
      where: { tenantId, isActive: true },
      order: { updatedAt: 'DESC' },
    });
  }

  async listVersions(tenantId: string, templateGroupId: string): Promise<ChecklistTemplate[]> {
    const versions = await this.templatesRepo.find({
      where: { tenantId, templateGroupId },
      order: { version: 'DESC' },
    });
    if (versions.length === 0) {
      throw new NotFoundException('Checklist template group not found');
    }
    return versions;
  }

  async findById(tenantId: string, templateId: string): Promise<ChecklistTemplate> {
    const template = await this.templatesRepo.findOne({ where: { id: templateId, tenantId } });
    if (!template) {
      throw new NotFoundException('Checklist template not found');
    }
    return template;
  }

  async create(tenantId: string, dto: CreateChecklistTemplateDto): Promise<ChecklistTemplate> {
    const template = this.templatesRepo.create({
      tenantId,
      templateGroupId: randomUUID(),
      name: dto.name.trim(),
      version: 1,
      schemaJson: dto.fields,
      isActive: true,
    });
    return this.templatesRepo.save(template);
  }

  async createNewVersion(
    tenantId: string,
    templateId: string,
    dto: UpdateChecklistTemplateDto,
  ): Promise<ChecklistTemplate> {
    return this.dataSource.transaction(async (manager) => {
      const existing = await manager.findOne(ChecklistTemplate, {
        where: { id: templateId, tenantId },
      });
      if (!existing) {
        throw new NotFoundException('Checklist template not found');
      }

      const latest = await manager.findOne(ChecklistTemplate, {
        where: { tenantId, templateGroupId: existing.templateGroupId },
        order: { version: 'DESC' },
      });
      const nextVersion = (latest?.version ?? existing.version) + 1;

      await manager.update(
        ChecklistTemplate,
        { tenantId, templateGroupId: existing.templateGroupId, isActive: true },
        { isActive: false },
      );

      const nextTemplate = manager.create(ChecklistTemplate, {
        tenantId,
        templateGroupId: existing.templateGroupId,
        name: dto.name?.trim() || existing.name,
        version: nextVersion,
        schemaJson: dto.fields,
        isActive: true,
      });

      return manager.save(nextTemplate);
    });
  }

  async deactivate(tenantId: string, templateId: string): Promise<ChecklistTemplate> {
    const template = await this.findById(tenantId, templateId);
    template.isActive = false;
    return this.templatesRepo.save(template);
  }
}
