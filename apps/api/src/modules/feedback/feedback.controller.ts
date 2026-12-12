import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { CreateFeedbackDto, ListFeedbackQueryDto } from './dto/feedback.dto';
import { FeedbackService } from './feedback.service';
import { MAX_AUDIO_SIZE_BYTES } from './services/audio-processor.service';
import { FeedbackQueueService } from './services/feedback-queue.service';

@ApiTags('feedback')
@ApiBearerAuth()
@Controller('feedback')
export class FeedbackController {
  constructor(
    private readonly feedbackService: FeedbackService,
    private readonly queueService: FeedbackQueueService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Submit text or audio feedback and enqueue AI processing' })
  @UseInterceptors(
    FileInterceptor('audio', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_AUDIO_SIZE_BYTES },
    }),
  )
  submit(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateFeedbackDto,
    @UploadedFile() audioFile?: Express.Multer.File,
  ) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.feedbackService.submit(user.tenantId, user.userId, dto, audioFile);
  }

  @Get('queue-health')
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Get BullMQ feedback queue depth and status' })
  async queueHealth() {
    const counts = await this.queueService.getQueueStats();
    return { status: 'ok', queue: 'feedback-processing', counts };
  }

  @Get()
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.AGENT, UserRole.AUDITOR)
  @ApiOperation({ summary: 'List tenant feedback submissions with filters and pagination' })
  list(@CurrentUser() user: AuthUser, @Query() query: ListFeedbackQueryDto) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.feedbackService.list(user.tenantId, query);
  }

  @Get('failed-jobs')
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'List failed processing jobs for the current tenant' })
  listFailedJobs(@CurrentUser() user: AuthUser) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.feedbackService.listFailedJobs(user.tenantId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get feedback submission details and processing job history' })
  findOne(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.feedbackService.findById(user.tenantId, id);
  }

  @Post(':id/retry')
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Retry a failed feedback processing job' })
  retry(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.feedbackService.retryFailedFeedback(user.tenantId, id);
  }
}
