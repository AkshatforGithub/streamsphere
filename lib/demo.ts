import type { DemoUser } from "./types";

/** Demo accounts shown on the login page. They match the users table seed. */
export const DEMO_USERS: DemoUser[] = [
  { id: "u-mira", name: "Mira Vance", role: "viewer", title: "Premium, 2 screens, mid-way through a few shows" },
  { id: "u-theo", name: "Theo Grant", role: "viewer", title: "Basic, 1 screen, Premium titles are locked" },
  { id: "u-lena", name: "Lena Ortiz", role: "viewer", title: "Plan expired 3 days ago" },
  { id: "u-nia", name: "Nia Okafor", role: "viewer", title: "New on Premium, no watch history yet" },
  { id: "u-elif", name: "Elif Demir", role: "editor", title: "Content editor: catalog, uploads, publishing" },
  { id: "u-ravi", name: "Ravi Menon", role: "ops", title: "Media ops: transcoding jobs and assets" },
  { id: "u-sam", name: "Sam Keller", role: "support", title: "Subscription support: extend, refund, end access" },
  { id: "u-ada", name: "Ada Brooks", role: "admin", title: "Analytics, incidents, audit, kill switch" },
];
