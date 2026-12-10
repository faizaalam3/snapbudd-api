import { Module } from '@nestjs/common';
import { WebsiteDrafts } from './website-drafts';
import { WebsiteCheckoutController } from './website-checkout.controller';

@Module({
  controllers: [WebsiteCheckoutController],
  providers: [WebsiteDrafts],
})
export class OrdersModule {}
