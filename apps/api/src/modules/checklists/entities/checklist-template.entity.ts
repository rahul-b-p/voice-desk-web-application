import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Tenant } from '../../tenants/entities/tenant.entity';

export enum ChecklistFieldType {
  YES_NO = 'yes_no',
  TEXT = 'text',
  NUMBER = 'number',
  SINGLE_SELECT = 'single_select',
  MULTI_SELECT = 'multi_select',
  RATING = 'rating',
  PHOTO = 'photo',
}

export interface ChecklistFieldSchema {
  id: string;
  label: string;
  type: ChecklistFieldType;
  required: boolean;
  options?: string[];
  minRatingPass?: number;
  expectedBoolean?: boolean;
}

@Entity('checklist_templates')
@Index('UQ_checklist_templates_group_version', ['tenantId', 'templateGroupId', 'version'], {
  unique: true,
})
export class ChecklistTemplate {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenant_id' })
  tenant!: Tenant;

  @Column({ name: 'template_group_id', type: 'uuid' })
  templateGroupId!: string;

  @Column({ type: 'varchar', length: 160 })
  name!: string;

  @Column({ type: 'integer', default: 1 })
  version!: number;

  @Column({ name: 'schema_json', type: 'jsonb' })
  schemaJson!: ChecklistFieldSchema[];

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
