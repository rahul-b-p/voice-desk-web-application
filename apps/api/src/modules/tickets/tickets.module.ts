import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TicketActivity } from './entities/ticket-activity.entity';
import { Ticket } from './entities/ticket.entity';
import { AutoTicketService } from './services/auto-ticket.service';
import { SlaService } from './services/sla.service';

@Module({
  imports: [TypeOrmModule.forFeature([Ticket, TicketActivity])],
  providers: [SlaService, AutoTicketService],
  exports: [SlaService, AutoTicketService, TypeOrmModule],
})
export class TicketsModule {}
