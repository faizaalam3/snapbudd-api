import { Test, TestingModule } from '@nestjs/testing';
import {
  ExecutionContext,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { FirebaseAuthGuard } from '../src/common/guards/firebase-auth.guard';
import { FirebaseService } from '../src/firebase/firebase.service';
import { WebsiteDrafts } from '../src/orders/website-drafts';

jest.mock('firebase-admin/auth', () => ({ getAuth: jest.fn() }));

describe('Website checkout API (e2e)', () => {
  let app: INestApplication<App>;
  const drafts = {
    receiveCheckout: jest.fn(() => ({
      draftId: 'draft_fixture',
      status: 'draft',
    })),
    checkoutKeyStatus: jest.fn(() => ({ configured: true })),
    createCheckoutKey: jest.fn(() => ({ key: 'fixture' })),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(FirebaseService)
      .useValue({})
      .overrideProvider(WebsiteDrafts)
      .useValue(drafts)
      .overrideGuard(FirebaseAuthGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          const req = context.switchToHttp().getRequest();
          if (req.headers.authorization !== 'Bearer portal-fixture')
            return false;
          req.firebaseUser = {
            merchantId: 'merchant_fixture',
            uid: 'user_fixture',
          };
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('reports the release without contacting Firebase', async () => {
    const a = await request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect('Cache-Control', 'no-store');
    const b = await request(app.getHttpServer()).get('/v1/health').expect(200);
    expect(a.body).toEqual({
      status: 'ok',
      service: 'snapbudd-api',
      version: '1.0.1',
      revision: null,
    });
    expect(b.body).toEqual(a.body);
  });

  it('reports the Render revision when a Git-free build has no baked SHA', async () => {
    const previous = process.env.RENDER_GIT_COMMIT;
    try {
      const revision = 'a'.repeat(40);
      process.env.RENDER_GIT_COMMIT = revision;
      const api = request(app.getHttpServer());
      const health = await api.get('/health').expect(200);
      expect(health.body.revision).toBe(revision);
      const alias = await api.get('/v1/health').expect(200);
      expect(alias.body.revision).toBe(revision);
      process.env.RENDER_GIT_COMMIT = 'invalid-revision';
      const invalid = await api.get('/health').expect(200);
      expect(invalid.body.revision).toBeNull();
    } finally {
      if (previous === undefined) delete process.env.RENDER_GIT_COMMIT;
      else process.env.RENDER_GIT_COMMIT = previous;
    }
  });

  it('routes only confirmed draft data to the current checkout service', async () => {
    const body = {
      widgetId: 'merchant_fixture',
      externalOrderId: 'shop:123',
      recipientName: 'QA Recipient',
      recipientPhone: '+4798765432',
      deliveryAddress: 'Jernbanetorget 1, Oslo, Norway',
      orderDescription: 'QA parcel',
    };
    await request(app.getHttpServer())
      .post('/v1/website-checkout')
      .set('Authorization', 'Bearer checkout-fixture')
      .send(body)
      .expect(201, { draftId: 'draft_fixture', status: 'draft' });
    expect(drafts.receiveCheckout).toHaveBeenCalledWith(
      body,
      'checkout-fixture',
    );
    await request(app.getHttpServer())
      .post('/v1/website-checkout')
      .set('Authorization', 'Bearer checkout-fixture')
      .send({ ...body, price: 99 })
      .expect(400);
    expect(drafts.receiveCheckout).toHaveBeenCalledTimes(1);
  });

  it('keeps the portal key endpoints behind authentication', async () => {
    const path = '/v1/website-checkout/key';
    await request(app.getHttpServer()).get(path).expect(403);
    await request(app.getHttpServer())
      .get(path)
      .set('Authorization', 'Bearer portal-fixture')
      .expect(200, { configured: true });
    await request(app.getHttpServer())
      .post(path)
      .set('Authorization', 'Bearer portal-fixture')
      .send({ replaceExisting: false })
      .expect(201);
    expect(drafts.createCheckoutKey).toHaveBeenCalledWith(
      'merchant_fixture',
      'user_fixture',
      false,
    );
  });

  it('does not register historical order, bid, payment, or credential routes', async () => {
    const api = request(app.getHttpServer());
    for (const path of [
      '/v1/orders',
      '/v1/orders/connection',
      '/v1/orders/outlets',
      '/v1/orders/example/bids',
      '/v1/portal/credentials',
    ]) {
      await api.get(path).expect(404);
    }
    for (const path of [
      '/v1/orders',
      '/v1/orders/website-drafts',
      '/v1/orders/example/payment',
      '/v1/portal/api-key/generate',
    ]) {
      await api.post(path).expect(404);
    }
  });
});
