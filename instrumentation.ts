export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NEXT_PHASE !== 'phase-production-build') {
    const { startPaymentExpiryWorker } = await import('./server/payment-expiry');
    startPaymentExpiryWorker();
    const {startTicketEmailWorker}=await import('./server/ticket-email');
    startTicketEmailWorker();
    const { startAuthCleanupWorker } = await import('./server/auth-cleanup');
    startAuthCleanupWorker();
    if (process.env.NODE_ENV === 'production') {
      const { startRouteSeedWorker } = await import('./server/route-seed-worker');
      startRouteSeedWorker();
    }
  }
}
