import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { Tenant } from '../tenants/entities/tenant.entity';
import { Notification } from './entities/notification.entity';
import { NotificationsController } from './notifications.controller';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationsService } from './notifications.service';
import { ExternalAlertsService } from './services/external-alerts.service';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Notification, Tenant]), AuthModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationsGateway, ExternalAlertsService],
  exports: [NotificationsService, NotificationsGateway, ExternalAlertsService],
})
export class NotificationsModule {}
