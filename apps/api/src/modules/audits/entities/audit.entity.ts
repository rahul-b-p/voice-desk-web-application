import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ChecklistTemplate } from '../../checklists/entities/checklist-template.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { User } from '../../users/entities/user.entity';

export interface AuditAnswerEntry {
  fieldId: string;
  value: unknown;
  notes?: string;
}

@Entity('audits')
@Index('IDX_audits_tenant_template_submitted', ['tenantId', 'templateId', 'submittedAt'])
export class Audit {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenant_id' })
  tenant!: Tenant;

  @Column({ name: 'template_id', type: 'uuid' })
  templateId!: string;

  @ManyToOne(() => ChecklistTemplate, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'template_id' })
  template!: ChecklistTemplate;

  @Column({ name: 'auditor_id', type: 'uuid' })
  auditorId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'auditor_id' })
  auditor!: User;

  @Column({ name: 'answers_json', type: 'jsonb' })
  answersJson!: AuditAnswerEntry[];

  @Column({ type: 'double precision' })
  score!: number;

  @CreateDateColumn({ name: 'submitted_at', type: 'timestamptz' })
  submittedAt!: Date;
}
