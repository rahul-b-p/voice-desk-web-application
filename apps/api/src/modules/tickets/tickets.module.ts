import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity';
import { TicketActivity } from './entities/ticket-activity.entity';
import { Ticket } from './entities/ticket.entity';
import { AutoTicketService } from './services/auto-ticket.service';
import { SlaService } from './services/sla.service';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';

@Module({
  imports: [TypeOrmModule.forFeature([Ticket, TicketActivity, User])],
  controllers: [TicketsController],
  providers: [SlaService, AutoTicketService, TicketsService],
  exports: [SlaService, AutoTicketService, TicketsService, TypeOrmModule],
})
export class TicketsModule {}
