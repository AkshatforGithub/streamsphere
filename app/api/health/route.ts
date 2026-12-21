/** Liveness: the process is up. No dependencies are touched. */
export const GET = () => Response.json({ status: "ok", service: "streamsphere", at: new Date().toISOString() });
