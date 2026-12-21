import { type Db } from "./db";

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
