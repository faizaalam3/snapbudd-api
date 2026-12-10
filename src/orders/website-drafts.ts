import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
} from 'class-validator';
import {
  createHash,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import type { MerchantContext } from '../common/types/merchant-context';
import { FirebaseService } from '../firebase/firebase.service';
import { trackingReference } from './order-integration';

function Trim() {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );
}

export class WebsiteDraftDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  widgetId!: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  externalOrderId!: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  recipientName!: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  recipientPhone!: string;

  @Trim()
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  recipientEmail?: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  deliveryAddress!: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  orderDescription!: string;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  deliveryNotes?: string;

  @Trim()
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true, disallow_auth: true })
  @MaxLength(2000)
  receiptUrl?: string;
}

function hash(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

@Injectable()
export class WebsiteDrafts {
  constructor(
    private readonly firebase: FirebaseService,
    private readonly config: ConfigService,
  ) {}

  private checkoutKeyRef(merchantId: string) {
    return this.firebase.db.collection('websiteCheckoutKeys').doc(merchantId);
  }

  async checkoutKeyStatus(merchantId: string) {
    const key = await this.checkoutKeyRef(merchantId).get();
    return { configured: key.exists };
  }

  async createCheckoutKey(
    merchantId: string,
    uid: string,
    replaceExisting?: boolean,
  ) {
    const db = this.firebase.db;
    const keyRef = this.checkoutKeyRef(merchantId);
    const key = 'sb_checkout_' + randomBytes(32).toString('base64url');
    await db.runTransaction(async (tx) => {
      const [member, merchant] = await Promise.all([
        tx.get(db.collection('merchant_users').doc(uid)),
        tx.get(db.collection('merchantprofiles').doc(merchantId)),
      ]);
      if (
        member.data()?.merchantId !== merchantId ||
        (member.data()?.status || 'active') !== 'active' ||
        merchant.data()?.status !== 'approved' ||
        merchant.data()?.restaurantMigration
      ) {
        throw new ForbiddenException(
          'An approved merchant workspace is required',
        );
      }
      if (replaceExisting === false && (await tx.get(keyRef)).exists) {
        throw new ConflictException(
          'A checkout key already exists. Use the existing key or confirm replacement.',
        );
      }
      tx.set(keyRef, {
        hash: hash(key),
        createdByUid: uid,
        updatedAt: this.firebase.serverTimestamp(),
      });
    });
    return { key };
  }

  receiveCheckout(input: WebsiteDraftDto, token?: string) {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(input.widgetId))
      throw new BadRequestException('Valid widget ID required');
    if (!token || !/^sb_checkout_[a-zA-Z0-9_-]{43}$/.test(token))
      throw new UnauthorizedException('Website checkout key required');
    return this.saveDraft(input.widgetId, input, hash(token));
  }

  async receive(merchant: MerchantContext, input: WebsiteDraftDto) {
    if (input.widgetId !== merchant.merchantId)
      throw new ForbiddenException(
        'This widget belongs to a different merchant',
      );

    return this.saveDraft(merchant.merchantId, input);
  }

  private async saveDraft(
    merchantId: string,
    input: WebsiteDraftDto,
    checkoutHash?: string,
  ) {
    if (!input.externalOrderId)
      throw new BadRequestException('Store order reference required');
    const orderId = 'website_' + hash([merchantId, input.externalOrderId]);
    const db = this.firebase.db;
    const profile = db.collection('merchantprofiles').doc(merchantId);
    const draft = profile.collection('websiteDrafts').doc(orderId);
    const details = {
      externalOrderId: input.externalOrderId,
      recipientName: input.recipientName,
      recipientPhone: input.recipientPhone,
      ...(input.recipientEmail ? { recipientEmail: input.recipientEmail } : {}),
      deliveryAddress: input.deliveryAddress,
      orderDescription: input.orderDescription,
      deliveryNotes: input.deliveryNotes || '',
      receiptUrl: input.receiptUrl || '',
    };
    const requestHash = hash(details);
    const origin = new URL(
      this.config.get<string>('merchantTrackingBaseUrl') ||
        'https://snapbudd.io',
    ).origin;
    const trackingUrlFor = (reference: string) =>
      origin + '/track/' + reference;
    const result = await db.runTransaction(async (tx) => {
      const [saved, currentMerchant] = await Promise.all([
        tx.get(draft),
        tx.get(profile),
      ]);
      if (checkoutHash) {
        const key: unknown = (
          await tx.get(this.checkoutKeyRef(merchantId))
        ).data()?.hash;
        if (
          typeof key !== 'string' ||
          !/^[a-f0-9]{64}$/.test(key) ||
          !timingSafeEqual(Buffer.from(key), Buffer.from(checkoutHash))
        ) {
          throw new UnauthorizedException('Invalid website checkout key');
        }
      }
      const merchantProfile = currentMerchant.data();
      if (
        merchantProfile?.status !== 'approved' ||
        merchantProfile.restaurantMigration
      )
        throw new ForbiddenException(
          'An approved merchant workspace is required',
        );
      if (saved.exists) {
        const previous = saved.data()!;
        if (previous.status === 'deleted')
          throw new ConflictException('This store order draft was deleted.');
        if (previous.requestHash !== requestHash)
          throw new ConflictException(
            'This store order already has a draft. Review changes in the merchant portal.',
          );
        let dropoffPin = previous.dropoffPin as string | undefined;
        if (!dropoffPin) {
          if (previous.status === 'draft') {
            dropoffPin = String(randomInt(1000, 10000));
            tx.update(draft, { dropoffPin });
          } else {
            const secret = await tx.get(
              db.collection('orderSecrets').doc(orderId),
            );
            dropoffPin = secret.data()?.dropoffPin as string | undefined;
            if (!dropoffPin)
              throw new ConflictException(
                'This delivery already exists without a recoverable drop-off PIN.',
              );
          }
        }
        const trackingId = String(previous.trackingId);
        return {
          trackingId,
          trackingUrl:
            typeof previous.trackingUrl === 'string' &&
            previous.trackingUrl.startsWith('https://')
              ? previous.trackingUrl
              : trackingUrlFor(trackingId),
          status: String(previous.status),
          dropoffPin,
        };
      }

      if (merchantProfile.websiteOrdersEnabled === false)
        throw new ForbiddenException(
          'Website order intake is paused for this merchant',
        );

      for (let attempt = 0; attempt < 8; attempt++) {
        const trackingId = trackingReference();
        const mapping = db.collection('trackingReferences').doc(trackingId);
        if ((await tx.get(mapping)).exists) continue;

        const dropoffPin = String(randomInt(1000, 10000));
        tx.create(mapping, {
          orderId,
          collection: 'orders',
          websiteMerchantId: merchantId,
        });
        tx.create(draft, {
          ...details,
          merchantId,
          source: 'website',
          status: 'draft',
          requestHash,
          trackingId,
          trackingUrl: trackingUrlFor(trackingId),
          dropoffPin,
          receivedAt: this.firebase.serverTimestamp(),
        });
        return {
          trackingId,
          trackingUrl: trackingUrlFor(trackingId),
          status: 'draft',
          dropoffPin,
        };
      }
      throw new ServiceUnavailableException(
        'Could not reserve tracking ID. Retry with the same store order.',
      );
    });
    return {
      draftId: orderId,
      ...result,
    };
  }
}
