import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";

// Add only this draft's profile contract without overwriting generated types for
// unrelated commerce tables absent from the isolated draft's structure.
type Profile = { id: string; display_name: string; avatar_url: string | null; created_at: string; updated_at: string };
type ProfileDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & {
    Tables: Database["public"]["Tables"] & {
      profiles: {
        Row: Profile;
        Insert: { id: string; display_name?: string; avatar_url?: string | null; created_at?: string; updated_at?: string };
        Update: { display_name?: string; avatar_url?: string | null; updated_at?: string };
        Relationships: [];
      };
    };
  };
};
// Same authenticated client and RLS, not a new connection or privileged client.
export const profileClient = supabase as unknown as SupabaseClient<ProfileDatabase>;