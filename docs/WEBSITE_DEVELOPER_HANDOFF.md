# Website developer handoff

Use the current [developer guide](DEVELOPER_GUIDE.md) for exact payloads, endpoints, retry behavior and payment recovery.

## Send confirmed checkouts to Website drafts

1. Open **Website integrations** in the approved merchant workspace, enter the store ID and choose Node.js or WooCommerce. Prepare the checkout script and copy it into the store server. Use the same store ID when replacing an integration.
2. Run it from the server after the store saves a confirmed order with SnapBudd selected. Keep the key and the original submission payload private. If submission fails temporarily, retry the same payload and keep the store order confirmed.
3. Open **Orders → Website drafts**. Confirm a saved outlet, the registered business address or a custom pickup address, then review the estimate and create the delivery. Verify the saved delivery and its payment state from Orders.

Before launch, verify in a test workspace that the draft appears once after retry and that the response stores the same tracking reference and PIN.
