import {
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { FirebaseService } from '../firebase/firebase.service';
import { WebsiteDrafts, WebsiteDraftDto } from './website-drafts';

jest.mock('../firebase/firebase.service', () => ({
  FirebaseService: class FirebaseService {},
}));

const merchant = {
  merchantId: 'merchant-one',
  status: 'approved',
  displayName: 'Merchant',
  ownerUid: 'owner',
};
const input: WebsiteDraftDto = {
  widgetId: merchant.merchantId,
  externalOrderId: 'store:123',
  recipientName: 'Recipient',
  recipientPhone: '+4712345678',
  deliveryAddress: 'Gate 10, 0123 Oslo, Norway',
  orderDescription: 'Two grocery bags',
};

function setup() {
  const records = new Map<string, Record<string, unknown>>([
    ['merchantprofiles/merchant-one', { status: 'approved' }],
    ['merchantprofiles/merchant-two', { status: 'approved' }],
    ['merchant_users/owner', { merchantId: 'merchant-one', status: 'active' }],
  ]);
  function collection(path: string) {
    return {
      doc: (id: string) => ({
        path: path + '/' + id,
        get: () => Promise.resolve({ exists: records.has(path + '/' + id) }),
        collection: (name: string) => collection(path + '/' + id + '/' + name),
      }),
    };
  }
  const firestore = {
    collection,
    async runTransaction<T>(run: (tx: unknown) => Promise<T>): Promise<T> {
      return run({
        get: ({ path }: { path: string }) =>
          Promise.resolve({
            exists: records.has(path),
            data: () => records.get(path),
          }),
        set: ({ path }: { path: string }, value: Record<string, unknown>) => {
          records.set(path, value);
        },
        update: (
          { path }: { path: string },
          value: Record<string, unknown>,
        ) => {
          expect(records.has(path)).toBe(true);
          records.set(path, { ...records.get(path), ...value });
        },
        create: (
          { path }: { path: string },
          value: Record<string, unknown>,
        ) => {
          expect(records.has(path)).toBe(false);
          records.set(path, value);
        },
      });
    },
  };
  const firebase = {
    db: firestore,
    serverTimestamp: () => 123,
  } as unknown as FirebaseService;
  return {
    service: new WebsiteDrafts(
      firebase,
      new ConfigService({
        merchantTrackingBaseUrl: 'https://tracking.test/track',
      }),
    ),
    records,
  };
}

it('creates one merchant-private draft and returns the same tracking link on retry', async () => {
  const { service, records } = setup();
  const first = await service.receive(merchant, input);
  expect(await service.receive(merchant, input)).toEqual(first);
  expect(first.trackingUrl).toBe(
    'https://tracking.test/track/' + first.trackingId,
  );
  expect(first.dropoffPin).toMatch(/^\d{4}$/);
  const draftPath =
    'merchantprofiles/merchant-one/websiteDrafts/' + first.draftId;
  expect(records.get(draftPath)).toMatchObject({
    status: 'draft',
    source: 'website',
    deliveryAddress: input.deliveryAddress,
    orderDescription: input.orderDescription,
    trackingUrl: first.trackingUrl,
    dropoffPin: first.dropoffPin,
  });
  expect(records.get('trackingReferences/' + first.trackingId)).toEqual({
    websiteMerchantId: merchant.merchantId,
    collection: 'orders',
    orderId: first.draftId,
  });
  expect(records.has('orders/' + first.draftId)).toBe(false);
  expect(first).not.toHaveProperty('deliveryAddress');
  await expect(
    service.receive(merchant, { ...input, deliveryAddress: 'Changed address' }),
  ).rejects.toBeInstanceOf(ConflictException);
});

it('rejects a retried checkout after the merchant deleted its draft', async () => {
  const { service, records } = setup();
  const first = await service.receive(merchant, input);
  const path = 'merchantprofiles/merchant-one/websiteDrafts/' + first.draftId;
  records.set(path, { status: 'deleted' });
  await expect(service.receive(merchant, input)).rejects.toThrow(
    'This store order draft was deleted.',
  );
  expect(records.get(path)).toEqual({ status: 'deleted' });
});

it('keeps the issued tracking destination when the configured host changes', async () => {
  const { service, records } = setup();
  const draft = await service.receive(merchant, input);
  const path = 'merchantprofiles/merchant-one/websiteDrafts/' + draft.draftId;
  const trackingUrl = 'https://previous.test/track/' + draft.trackingId;
  records.set(path, { ...records.get(path), trackingUrl });
  await expect(service.receive(merchant, input)).resolves.toEqual({
    ...draft,
    trackingUrl,
  });
});

it('backfills old drafts and uses the original delivery PIN for an already converted draft', async () => {
  const { service, records } = setup();
  const first = await service.receive(merchant, input);
  const path = 'merchantprofiles/merchant-one/websiteDrafts/' + first.draftId;
  const oldDraft = { ...records.get(path) };
  delete oldDraft.dropoffPin;
  records.set(path, oldDraft);
  const backfilled = await service.receive(merchant, input);
  expect(backfilled.dropoffPin).toMatch(/^\d{4}$/);
  await expect(service.receive(merchant, input)).resolves.toEqual(backfilled);

  records.set(path, { ...oldDraft, status: 'converted' });
  records.set('orderSecrets/' + first.draftId, { dropoffPin: '1234' });
  await expect(service.receive(merchant, input)).resolves.toMatchObject({
    trackingId: first.trackingId,
    status: 'converted',
    dropoffPin: '1234',
  });
});

it('isolates identical store order IDs between merchants and rejects another widget ID', async () => {
  const { service } = setup();
  const secondMerchant = { ...merchant, merchantId: 'merchant-two' };
  await expect(service.receive(secondMerchant, input)).rejects.toBeInstanceOf(
    ForbiddenException,
  );
  const first = await service.receive(merchant, input);
  const second = await service.receive(secondMerchant, {
    ...input,
    widgetId: secondMerchant.merchantId,
  });
  expect(first.draftId).not.toBe(second.draftId);
});

it('pauses new website orders without invalidating prior submissions', async () => {
  const { service, records } = setup();
  const existing = await service.receive(merchant, input);
  const path = 'merchantprofiles/merchant-one';
  records.set(path, { status: 'approved', websiteOrdersEnabled: false });
  await expect(service.receive(merchant, input)).resolves.toEqual(existing);
  const newOrder = { ...input, externalOrderId: 'store:456' };
  await expect(service.receive(merchant, newOrder)).rejects.toBeInstanceOf(
    ForbiddenException,
  );
  records.set(path, { status: 'approved', websiteOrdersEnabled: true });
  await expect(service.receive(merchant, newOrder)).resolves.toMatchObject({
    status: 'draft',
  });
});

it('issues a website-only key to an authorized member and invalidates the previous key on rotation', async () => {
  const { service, records } = setup();
  await expect(service.checkoutKeyStatus(merchant.merchantId)).resolves.toEqual(
    { configured: false },
  );
  await expect(
    service.createCheckoutKey('merchant-two', 'owner'),
  ).rejects.toBeInstanceOf(ForbiddenException);
  const { key } = await service.createCheckoutKey(
    merchant.merchantId,
    'owner',
    false,
  );
  expect(key).toMatch(/^sb_checkout_[a-zA-Z0-9_-]{43}$/);
  expect(
    JSON.stringify(records.get('websiteCheckoutKeys/merchant-one')),
  ).not.toContain(key);
  await expect(service.checkoutKeyStatus(merchant.merchantId)).resolves.toEqual(
    { configured: true },
  );
  expect(() => service.receiveCheckout(input, 'sb_live_test')).toThrow(
    UnauthorizedException,
  );
  await expect(
    service.receiveCheckout({ ...input, widgetId: 'merchant-two' }, key),
  ).rejects.toBeInstanceOf(UnauthorizedException);
  const draft = await service.receiveCheckout(input, key);
  await expect(
    service.createCheckoutKey(merchant.merchantId, 'owner', false),
  ).rejects.toBeInstanceOf(ConflictException);
  await expect(service.receiveCheckout(input, key)).resolves.toEqual(draft);
  const rotated = await service.createCheckoutKey(merchant.merchantId, 'owner');
  expect(rotated.key).not.toEqual(key);
  await expect(service.receiveCheckout(input, key)).rejects.toBeInstanceOf(
    UnauthorizedException,
  );
  await expect(service.receiveCheckout(input, rotated.key)).resolves.toEqual(
    draft,
  );
  records.set('merchantprofiles/merchant-one', { status: 'suspended' });
  await expect(
    service.receiveCheckout(input, rotated.key),
  ).rejects.toBeInstanceOf(ForbiddenException);
});
