import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChecklistsController } from './checklists.controller';
import { ChecklistsService } from './checklists.service';
import { ChecklistTemplate } from './entities/checklist-template.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ChecklistTemplate])],
  controllers: [ChecklistsController],
  providers: [ChecklistsService],
  exports: [ChecklistsService, TypeOrmModule],
})
export class ChecklistsModule {}
