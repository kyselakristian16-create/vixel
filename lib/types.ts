export type Profile = {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  credits: number;
  api_token: string;
  plan: string;
  plugin_last_seen: string | null;
  roblox_username?: string | null;
};

export type ChatMessage = {
  id: number;
  role: "user" | "assistant";
  content: string;
  created_at: string;
};

export type PluginCommand = {
  id: number;
  prompt: string | null;
  actions: RobloxAction[];
  status: "pending" | "delivered" | "done" | "error";
  created_at: string;
  delivered_at: string | null;
};

export type PluginError = {
  id: number;
  command_id: number | null;
  message: string;
  context: string | null;
  created_at: string;
};

export type RobloxAction = {
  action: string;
  [key: string]: unknown;
};

export type DashboardState = {
  profile: Profile;
  connected: boolean;
  commands: PluginCommand[];
  errors: PluginError[];
  messages: ChatMessage[];
};
