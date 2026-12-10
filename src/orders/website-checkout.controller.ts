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
import { IsBoolean, IsOptional } from 'class-validator';
import { Transform } from 'class-transformer';

class WebsiteCheckoutKeyDto {
  @Transform(({ obj }) => obj.replaceExisting)
  @IsOptional()
  @IsBoolean()
  replaceExisting?: boolean;
}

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
  @Header('Cache-Control', 'no-store')
  @UseGuards(FirebaseAuthGuard)
  status(@CurrentFirebaseUser() user: { merchantId: string }) {
    return this.drafts.checkoutKeyStatus(user.merchantId);
  }

  @Post('key')
  @Header('Cache-Control', 'no-store')
  @UseGuards(FirebaseAuthGuard)
  createKey(
    @CurrentFirebaseUser() user: { uid: string; merchantId: string },
    @Body() input?: WebsiteCheckoutKeyDto,
  ) {
    return this.drafts.createCheckoutKey(
      user.merchantId,
      user.uid,
      input?.replaceExisting,
    );
  }
}
