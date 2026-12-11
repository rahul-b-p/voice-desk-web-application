import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChecklistTemplate } from '../checklists/entities/checklist-template.entity';
import { TicketsModule } from '../tickets/tickets.module';
import { AuditsController } from './audits.controller';
import { AuditsService } from './audits.service';
import { Audit } from './entities/audit.entity';
import { AuditScoringService } from './services/audit-scoring.service';

@Module({
  imports: [TypeOrmModule.forFeature([Audit, ChecklistTemplate]), TicketsModule],
  controllers: [AuditsController],
  providers: [AuditsService, AuditScoringService],
  exports: [AuditsService, AuditScoringService, TypeOrmModule],
})
export class AuditsModule {}
