import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentFirebaseUser } from '../common/decorators/current-merchant.decorator';
import { FirebaseAuthGuard } from '../common/guards/firebase-auth.guard';
import { WebsiteDraftDto, WebsiteDrafts } from './website-drafts';

@Controller('v1/website-checkout')
export class WebsiteCheckoutController {
  constructor(private readonly drafts: WebsiteDrafts) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  submit(
    @Headers('authorization') authorization: string | undefined,
    @Body() draft: WebsiteDraftDto,
  ) {
    const key = authorization?.startsWith('Bearer ')
      ? authorization.slice(7)
      : undefined;
    return this.drafts.receiveCheckout(draft, key);
  }

  @Get('key')
  @UseGuards(FirebaseAuthGuard)
  status(@CurrentFirebaseUser() user: { merchantId: string }) {
    return this.drafts.checkoutKeyStatus(user.merchantId);
  }

  @Post('key')
  @Header('Cache-Control', 'no-store')
  @UseGuards(FirebaseAuthGuard)
  createKey(@CurrentFirebaseUser() user: { uid: string; merchantId: string }) {
    return this.drafts.createCheckoutKey(user.merchantId, user.uid);
  }
}
