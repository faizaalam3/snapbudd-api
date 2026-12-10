const sandbox = () => process.env.SNAPBUDD_ENV === 'sandbox';
const sandboxProjectId = 'demo-snapbudd';
const sandboxHost = /^127\.0\.0\.1:\d+$/;

export function validateEnvironment() {
  const emulatorHosts = [
    process.env.FIRESTORE_EMULATOR_HOST,
    process.env.FIREBASE_AUTH_EMULATOR_HOST,
  ];
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (sandbox()) {
    if (
      !emulatorHosts.every((host) => host && sandboxHost.test(host)) ||
      (projectId && projectId !== sandboxProjectId)
    ) {
      throw new Error(
        'Sandbox requires loopback Firebase emulators and the demo-snapbudd project.',
      );
    }
  } else if (emulatorHosts.some(Boolean) || projectId?.startsWith('demo-')) {
    throw new Error('The live API cannot use the Firebase emulators.');
  }
}

export default () => {
  validateEnvironment();
  const isSandbox = sandbox();
  return {
    port: parseInt(process.env.PORT ?? (isSandbox ? '3031' : '3000'), 10),
    host: isSandbox ? '127.0.0.1' : (process.env.API_HOST ?? '0.0.0.0'),
    sandbox: isSandbox,
    firebase: {
      projectId: isSandbox
        ? sandboxProjectId
        : (process.env.FIREBASE_PROJECT_ID ?? 'snapbudd-1'),
    },
    stripe: {
      secretKey: isSandbox
        ? (process.env.STRIPE_TEST_SECRET_KEY ?? '')
        : (process.env.STRIPE_SECRET_KEY ?? ''),
    },
    platform: {
      fixedFeeNok: parseInt(process.env.PLATFORM_FIXED_FEE_NOK ?? '29', 10),
      percentFee: parseFloat(process.env.PLATFORM_PERCENT_FEE ?? '0.1'),
    },
    googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY ?? '',
    apiBaseUrl: process.env.API_BASE_URL ?? 'http://localhost:3000',
    merchantPaymentUrl: isSandbox
      ? 'http://127.0.0.1:5001/demo-snapbudd/us-central1/merchantDeliveryPayment'
      : (process.env.MERCHANT_PAYMENT_URL ??
        `https://us-central1-${process.env.FIREBASE_PROJECT_ID ?? 'snapbudd-1'}.cloudfunctions.net/merchantDeliveryPayment`),
    merchantTrackingBaseUrl: isSandbox
      ? 'http://localhost:5173/track'
      : (process.env.MERCHANT_TRACKING_BASE_URL ?? 'https://snapbudd.io/track'),
    corsOrigins: (process.env.CORS_ORIGINS ?? '*')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  };
};
