import { MerchantPaymentService } from './merchant-payment.service';
import { Module } from '@nestjs/common';
import { WebsiteDrafts } from './website-drafts';
import { WebsiteCheckoutController } from './website-checkout.controller';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { PricingService } from '../pricing/pricing.service';
import { ServiceAreaService } from '../service-area/service-area.service';

@Module({
  controllers: [OrdersController, WebsiteCheckoutController],
  providers: [
    MerchantPaymentService,
    WebsiteDrafts,
    OrdersService,
    PricingService,
    ServiceAreaService,
  ],
})
export class OrdersModule {}
