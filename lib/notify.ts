import { pool, q, type Db } from "./db";
import { sandboxSend } from "./sandbox";
import { getSetting } from "./settings";

/** Emails go to an outbox table; the dispatcher sends them through the sandbox mailer with retries. */
export async function queueEmail(db: Db, userId: string | null, to: string, kind: string, subject: string, body: string) {
  await db.query("INSERT INTO notifications (user_id, to_email, kind, subject, body) VALUES ($1, $2, $3, $4, $5)", [userId, to, kind, subject, body]);
}

export async function notifyRole(db: Db, role: string, kind: string, subject: string, body: string) {
  await db.query(
    "INSERT INTO notifications (user_id, to_email, kind, subject, body) SELECT id, email, $2, $3, $4 FROM users WHERE role = $1",
    [role, kind, subject, body],
  );
}

/** Sends queued emails; a failed send is retried on the next run, up to three attempts. */
export async function dispatchEmails(limit = 20) {
  const outage = await getSetting("email_outage");
  const batch = await q<{ id: string; attempts: number }>(
    `UPDATE notifications SET attempts = attempts + 1 WHERE id IN (
       SELECT id FROM notifications WHERE status = 'queued' ORDER BY created_at LIMIT $1 FOR UPDATE SKIP LOCKED)
     RETURNING id, attempts`,
    [limit],
  );
  const out = { sent: 0, retry: 0, failed: 0 };
  for (const n of batch) {
    try {
      await sandboxSend(outage);
      await pool.query("UPDATE notifications SET status = 'sent', sent_at = now(), last_error = NULL WHERE id = $1", [n.id]);
      out.sent++;
    } catch (e) {
      const final = n.attempts >= 3;
      await pool.query("UPDATE notifications SET status = $2, last_error = $3 WHERE id = $1", [n.id, final ? "failed" : "queued", (e as Error).message]);
      out[final ? "failed" : "retry"]++;
    }
  }
  return out;
}
