import { z } from "zod";
import { authed } from "@/lib/auth";
import { q, q1 } from "@/lib/db";
import { body, route } from "@/lib/http";

export const GET = route(async (req) => {
  const u = await authed(req);
  return {
    items: await q(
      `SELECT d.id, d.name, d.kind, EXISTS (SELECT 1 FROM playback_sessions s WHERE s.device_id = d.id AND s.status = 'active'
                AND s.last_heartbeat > now() - interval '2 minutes') AS watching
         FROM devices d WHERE d.user_id = $1 ORDER BY d.name`,
      [u.id],
    ),
  };
});

const Input = z.object({ name: z.string().trim().min(1).max(40), kind: z.enum(["tv", "phone", "laptop", "tablet"]) });

export const POST = route(async (req) => {
  const u = await authed(req);
  const d = Input.parse(await body(req));
  return Response.json(await q1("INSERT INTO devices (user_id, name, kind) VALUES ($1, $2, $3) RETURNING id, name, kind", [u.id, d.name, d.kind]), { status: 201 });
});
