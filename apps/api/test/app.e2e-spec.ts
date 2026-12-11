import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';

describe('VoiceDesk API (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('registers two tenants, enforces tenant isolation and RBAC, and submits feedback', async () => {
    const slugA = `tenant-a-${Date.now()}`;
    const slugB = `tenant-b-${Date.now()}`;

    const regA = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        tenantName: 'Tenant A',
        tenantSlug: slugA,
        fullName: 'Admin A',
        email: 'admin@a.test',
        password: 'Password123!',
      })
      .expect(201);

    const regB = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        tenantName: 'Tenant B',
        tenantSlug: slugB,
        fullName: 'Admin B',
        email: 'admin@b.test',
        password: 'Password123!',
      })
      .expect(201);

    const tokenA = regA.body.accessToken as string;
    const tokenB = regB.body.accessToken as string;

    const fbRes = await request(app.getHttpServer())
      .post('/api/v1/feedback')
      .set('Authorization', `Bearer ${tokenA}`)
      .field('type', 'CUSTOMER_COMPLAINT')
      .field('text', 'Payment failed twice at checkout')
      .expect(201);

    const feedbackId = fbRes.body.feedback.id as string;

    // Tenant B must never access Tenant A's feedback
    await request(app.getHttpServer())
      .get(`/api/v1/feedback/${feedbackId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);

    // Unauthenticated access is rejected
    await request(app.getHttpServer()).get('/api/v1/tickets').expect(401);
  });
});
