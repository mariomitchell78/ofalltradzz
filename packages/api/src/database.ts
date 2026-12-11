/**
 * Database types for the Phase 1 schema (supabase/migrations/2026121100*).
 * Hand-written until a Supabase project exists; then replaced by
 * `supabase gen types typescript` in CI, which fails on drift.
 */
import type { AppRole } from '@ofalltradzz/schemas';

type Timestamp = string;
type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Table<Row, Insert = Partial<Row>, Update = Partial<Row>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<{ id: string; display_name: string | null; avatar_path: string | null; created_at: Timestamp; updated_at: Timestamp }, never, { display_name?: string | null; avatar_path?: string | null }>;
      user_roles: Table<{ user_id: string; role: AppRole; granted_by: string | null; granted_at: Timestamp }, never, never>;
      client_profiles: Table<{ user_id: string; service_interests: string[]; onboarding_completed_at: Timestamp | null; created_at: Timestamp; updated_at: Timestamp }, never, { service_interests?: string[]; onboarding_completed_at?: Timestamp | null }>;
      provider_profiles: Table<{ user_id: string; business_name: string | null; bio: string | null; city: string | null; region: string | null; country: string; is_public: boolean; created_at: Timestamp; updated_at: Timestamp }, never, { business_name?: string | null; bio?: string | null; city?: string | null; region?: string | null; country?: string; is_public?: boolean }>;
      platform_settings: Table<{ key: string; value: Json; description: string; is_public: boolean; updated_at: Timestamp; updated_by: string | null }, { key: string; value: Json; description: string; is_public?: boolean }>;
      feature_flags: Table<{ key: string; enabled: boolean; rollout_percent: number; description: string; updated_at: Timestamp; updated_by: string | null }, { key: string; description: string; enabled?: boolean; rollout_percent?: number }>;
      admin_audit_logs: Table<{ id: number; actor_id: string | null; action: string; target_table: string | null; target_id: string | null; before: Json | null; after: Json | null; reason: string | null; created_at: Timestamp }, never, never>;
    };
    Views: Record<string, never>;
    Functions: {
      select_role: { Args: { p_role: AppRole }; Returns: undefined };
      has_app_role: { Args: { p_role: AppRole }; Returns: boolean };
      is_staff: { Args: Record<string, never>; Returns: boolean };
      admin_grant_role: { Args: { p_user: string; p_role: AppRole; p_reason: string }; Returns: undefined };
      admin_revoke_role: { Args: { p_user: string; p_role: AppRole; p_reason: string }; Returns: undefined };
    };
    Enums: { app_role: AppRole };
    CompositeTypes: Record<string, never>;
  };
};
