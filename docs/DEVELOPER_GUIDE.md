# Merchant website delivery integration

Use the API address in the script copied from the merchant portal. Render serves production at `https://snapbudd-api.onrender.com`. The website script sends `Authorization: Bearer <checkout-key>`. The two key-management routes are for the signed-in merchant portal.

Check `GET /health` for the service status, build version and deployed revision.

## Website draft intake contract

Open **Website integrations** in the merchant portal. Enter your stable store ID, then generate a checkout key or use the existing key from your store server. Choose Node.js or WooCommerce and copy the ready-to-install server script. In WooCommerce, also enter the shipping rate as a method and instance ID, such as `flat_rate:12`. Install the script on the server only. Keep it in private deployment storage and out of browser bundles, public repositories and logs. An environment-variable version is available when your host manages secrets separately. Keep the same store ID if you replace the script or rotate its key.

`POST /v1/website-checkout` is a draft-intake endpoint, not a delivery-creation endpoint. The website sends the confirmed store order and recipient/drop-off information. SnapBudd checks that the bearer checkout key belongs to the merchant in `widgetId`. Send recipient and store-order details only.

The request is a JSON object. Unknown properties are rejected.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `widgetId` | `string` | yes | The merchant ID issued by SnapBudd; must match the checkout key. |
| `externalOrderId` | `string` | yes | Stable website order reference, max 128 characters. Use the same value when retrying. |
| `recipientName` | `string` | yes | Delivery recipient, max 120 characters. |
| `recipientPhone` | `string` | yes | Recipient phone in international format, max 40 characters. |
| `recipientEmail` | `string` | no | Recipient email, valid email and max 254 characters. |
| `deliveryAddress` | `string` | yes | Complete drop-off address including street, postal code, city and country, max 500 characters. |
| `orderDescription` | `string` | yes | Items and quantities or a package summary, 1–500 characters. |
| `deliveryNotes` | `string` | no | Drop-off/access instructions, max 500 characters. |
| `receiptUrl` | `string` | no | HTTPS receipt URL with no embedded credentials, max 2000 characters. |

Example request:

```json
{
  "widgetId": "YOUR_MERCHANT_ID",
  "externalOrderId": "northline:order-123",
  "recipientName": "Recipient name",
  "recipientPhone": "+4798765432",
  "recipientEmail": "recipient@example.com",
  "deliveryAddress": "Aker Brygge 10, 0250 Oslo, Norway",
  "orderDescription": "2 × coffee, 1 × sourdough bread",
  "deliveryNotes": "Ring the bell at the main entrance",
  "receiptUrl": "https://your-shop.example/receipts/order-123.pdf"
}
```

The response is a draft confirmation:

```json
{
  "draftId": "website_<sha256>",
  "status": "draft",
  "trackingId": "ABCD234567",
  "trackingUrl": "https://snapbudd.io/track/ABCD234567",
  "dropoffPin": "4826"
}
```

Save all five values privately against the website order. A retry with the same merchant and `externalOrderId` plus identical data returns the same draft. A changed retry returns `409`; show it for review instead of creating another order. Keep the checkout key on the server and never expose it in browser code or logs.

For Node.js, save the output of `buildSnapBuddDraft` in the private store order or job queue before calling `submitSnapBuddDraft`. Retry transport errors, HTTP 408, HTTP 429 and server errors using the saved payload. Keep the store order confirmed if SnapBudd is unavailable. The WooCommerce plugin persists the original payload on the order and schedules retryable failures through Action Scheduler.

## Merchant review

Open **Orders → Website drafts**. The merchant confirms the pickup address, recipient details and delivery price, then creates and pays for the delivery in the portal. The intake response is available immediately for the merchant's records. The public tracking link starts showing delivery progress once the delivery is ready for tracking.
