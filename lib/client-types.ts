export type TitleCard = {
  id: string; name: string; kind: string; genre: string; year: number; color: string; ink: string; image?: string | null;
  tier_required: number; status?: string; synopsis?: string; locked?: boolean; episode_count?: number; tags?: string[];
};
export type Episode = { id: string; season: number; number: number; name: string; asset_id: string | null; asset_status: string | null; duration_s: number | null; position_s: number | null; completed: boolean | null };
export type TitleDetail = TitleCard & { synopsis: string; tags: string[]; version: number; plan_tier: number; episodes: Episode[]; published_at: string | null };
export type ContinueItem = { title_id: string; name: string; color: string; ink: string; image?: string | null; genre: string; year: number; kind: string; synopsis: string; episode_id: string; episode: string; position_s: number; duration_s: number; device: string | null; locked: boolean };
export type Rec = TitleCard & { score: number; reason: string; plays_7d: number };
export type Home = {
  hero: (Partial<ContinueItem> & Partial<Rec> & { mode: "resume" | "start"; title_id: string; name: string; color: string; ink: string; image?: string | null }) | null;
  continue_watching: ContinueItem[];
  recommendations: { strategy: "personal" | "popular"; items: Rec[] };
  plan_tier: number;
};
export type Device = { id: string; name: string; kind: string; watching: boolean };
