# SnapBudd Website Checkout API

The merchant's server submits a confirmed store order to SnapBudd. The merchant reviews it under **Orders → Website drafts**, chooses the pickup address, and creates and pays for the delivery from the portal.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Service status, build version and Git revision |
| GET | `/v1/health` | Compatibility health probe |
| POST | `/v1/website-checkout` | Create a website draft or recover the same draft on retry |
| GET | `/v1/website-checkout/key` | Merchant portal checks whether a checkout key exists |
| POST | `/v1/website-checkout/key` | Merchant portal creates or rotates the checkout key |

The [website developer guide](docs/DEVELOPER_GUIDE.md) documents the payload, authentication, retry behavior and handoff. Use the server script from **Website integrations** in the merchant portal.

## Run locally

Use Node.js 22 or later. With the local SnapBudd Firebase emulators running, install dependencies and start the API in sandbox mode.

```sh
npm install
npm run start:sandbox
curl http://127.0.0.1:3031/health
```

Run the checks with `npm test -- --runInBand`, `npm run test:e2e -- --runInBand` and `node --test scripts/write-release.test.cjs`. The tests mock Firebase and make no production calls.

## Deploy and verify

The [Render service](https://snapbudd-api.onrender.com/health) builds release metadata as part of `npm run build`. Each successive Git commit on the linked release branch increments the patch version, starting at `1.0.1`. Rebuilding the same commit keeps its version. A skipped commit can cause a skipped patch number. Compare the full `revision` from `GET /health` with the intended deploy commit. Archive builds without Git history use the package version.

See [Deploy on Render](docs/DEPLOY_RENDER.md) for the production environment and verification steps.
