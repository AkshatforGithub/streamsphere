export type Role = "viewer" | "editor" | "ops" | "support" | "admin";
export type DemoUser = { id: string; name: string; role: Role; title: string };

export const ROLE_LABEL: Record<Role, string> = { viewer: "Viewer", editor: "Content editor", ops: "Media ops", support: "Subscription support", admin: "Administrator" };
