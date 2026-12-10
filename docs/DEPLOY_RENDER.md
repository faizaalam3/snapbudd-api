# Deploy SnapBudd Website Checkout on Render

Use the existing `snapbudd-api` web service, with its intended release branch selected in Settings. The repository blueprint configures the Node runtime.

| Setting | Value |
| --- | --- |
| Build command | `npm install --include=dev && npm run build` |
| Start command | `node dist/main.js` |
| Health check path | `/health` |
| Node version | 22 or later |

Render sets `PORT`. Use `FIREBASE_PROJECT_ID=snapbudd-1` and configure `FIREBASE_SERVICE_ACCOUNT_JSON` in Render's secret environment settings. Keep the credential outside the repository. Use `CORS_ORIGINS` to configure which browser origins can use the portal's key-management routes. `MERCHANT_TRACKING_BASE_URL` controls the origin of the tracking link.

## Verify the release

```sh
curl -fsS https://snapbudd-api.onrender.com/health
```

Compare the full `revision` with the commit shown in Render's Deploys tab. The patch number follows successive first-parent commits on the linked release branch, starting at `1.0.1`. Redeploying the same revision keeps the same number. Builds without the release baseline use the package version and still report the revision when available.

The portal uses the same API origin for checkout keys and for the script generated in **Website integrations**. Keep its existing origin when deploying these route changes. If you move the API, set `NEXT_PUBLIC_SNAPBUDD_CHECKOUT_BASE_URL` in the portal and replace scripts still pointing at the previous host.

Verify draft intake in a test workspace using the [developer guide](DEVELOPER_GUIDE.md). Send a confirmed test checkout twice and check for one row in **Orders → Website drafts**, with the same tracking reference and drop-off PIN on both responses.
