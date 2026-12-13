export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      custody_events: {
        Row: {
          authority_decision_id: string | null
          command_id: string | null
          correlation_id: string
          created_at: string
          event_hash: string
          event_type: string
          evidence_id: string
          external_object_id: string | null
          id: string
          payload: NonNullable<Json>
          previous_event_hash: string | null
          provider: string | null
          sequence_no: number
        }
        ComputedFields: never
        Insert: {
          authority_decision_id?: string | null
          command_id?: string | null
          correlation_id: string
          created_at?: string
          event_hash: string
          event_type: string
          evidence_id: string
          external_object_id?: string | null
          id?: string
          payload: NonNullable<Json>
          previous_event_hash?: string | null
          provider?: string | null
          sequence_no?: never
        }
        Update: {
          authority_decision_id?: string | null
          command_id?: string | null
          correlation_id?: string
          created_at?: string
          event_hash?: string
          event_type?: string
          evidence_id?: string
          external_object_id?: string | null
          id?: string
          payload?: NonNullable<Json>
          previous_event_hash?: string | null
          provider?: string | null
          sequence_no?: never
        }
        Relationships: []
      }
      findings: {
        Row: {
          citation: string | null
          contrary_source_ids: string[]
          created_at: string
          currentness_checked_at: string | null
          id: string
          issue_id: string
          jurisdiction_id: string | null
          pinpoint: string | null
          proposition: string
          reasoning_summary: string | null
          source_ids: string[]
          truth_state: string
          updated_at: string
          user_id: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          citation?: string | null
          contrary_source_ids?: string[]
          created_at?: string
          currentness_checked_at?: string | null
          id?: string
          issue_id: string
          jurisdiction_id?: string | null
          pinpoint?: string | null
          proposition: string
          reasoning_summary?: string | null
          source_ids?: string[]
          truth_state?: string
          updated_at?: string
          user_id: string
          verified_at?: string | null
        }
        Update: {
          citation?: string | null
          contrary_source_ids?: string[]
          created_at?: string
          currentness_checked_at?: string | null
          id?: string
          issue_id?: string
          jurisdiction_id?: string | null
          pinpoint?: string | null
          proposition?: string
          reasoning_summary?: string | null
          source_ids?: string[]
          truth_state?: string
          updated_at?: string
          user_id?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "findings_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: false
            referencedRelation: "issues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "findings_jurisdiction_id_fkey"
            columns: ["jurisdiction_id"]
            isOneToOne: false
            referencedRelation: "jurisdictions"
            referencedColumns: ["id"]
          },
        ]
      }
      issue_books: {
        Row: {
          book_id: string
          created_at: string
          id: string
          issue_id: string
          relevance_note: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          book_id: string
          created_at?: string
          id?: string
          issue_id: string
          relevance_note?: string | null
          user_id: string
        }
        Update: {
          book_id?: string
          created_at?: string
          id?: string
          issue_id?: string
          relevance_note?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "issue_books_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "legal_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "issue_books_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: false
            referencedRelation: "issues"
            referencedColumns: ["id"]
          },
        ]
      }
      issue_elements: {
        Row: {
          burden_side: string | null
          created_at: string
          element: string
          evidence_needed: string | null
          id: string
          issue_id: string
          legal_source_ids: string[]
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          burden_side?: string | null
          created_at?: string
          element: string
          evidence_needed?: string | null
          id?: string
          issue_id: string
          legal_source_ids?: string[]
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          burden_side?: string | null
          created_at?: string
          element?: string
          evidence_needed?: string | null
          id?: string
          issue_id?: string
          legal_source_ids?: string[]
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "issue_elements_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: false
            referencedRelation: "issues"
            referencedColumns: ["id"]
          },
        ]
      }
      issue_sources: {
        Row: {
          created_at: string
          id: string
          issue_id: string
          relevance_note: string | null
          source_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          issue_id: string
          relevance_note?: string | null
          source_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          issue_id?: string
          relevance_note?: string | null
          source_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "issue_sources_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: false
            referencedRelation: "issues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "issue_sources_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "legal_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      issues: {
        Row: {
          as_of_date: string | null
          created_at: string
          description: string | null
          event_date: string | null
          facts: string | null
          id: string
          issue_area: string | null
          jurisdiction_id: string | null
          jurisdiction_note: string | null
          parties: string | null
          sides: string | null
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          as_of_date?: string | null
          created_at?: string
          description?: string | null
          event_date?: string | null
          facts?: string | null
          id?: string
          issue_area?: string | null
          jurisdiction_id?: string | null
          jurisdiction_note?: string | null
          parties?: string | null
          sides?: string | null
          status?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          as_of_date?: string | null
          created_at?: string
          description?: string | null
          event_date?: string | null
          facts?: string | null
          id?: string
          issue_area?: string | null
          jurisdiction_id?: string | null
          jurisdiction_note?: string | null
          parties?: string | null
          sides?: string | null
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "issues_jurisdiction_id_fkey"
            columns: ["jurisdiction_id"]
            isOneToOne: false
            referencedRelation: "jurisdictions"
            referencedColumns: ["id"]
          },
        ]
      }
      jurisdictions: {
        Row: {
          country_code: string | null
          created_at: string
          id: string
          layer: string
          legal_system: string | null
          metadata: NonNullable<Json>
          name: string
          notes: string | null
          official_languages: string[]
          parent_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          country_code?: string | null
          created_at?: string
          id?: string
          layer: string
          legal_system?: string | null
          metadata?: NonNullable<Json>
          name: string
          notes?: string | null
          official_languages?: string[]
          parent_id?: string | null
          updated_at?: string
        }
        Update: {
          country_code?: string | null
          created_at?: string
          id?: string
          layer?: string
          legal_system?: string | null
          metadata?: NonNullable<Json>
          name?: string
          notes?: string | null
          official_languages?: string[]
          parent_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "jurisdictions_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "jurisdictions"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_books: {
        Row: {
          author: string | null
          book_type: string
          catalog_url: string | null
          created_at: string
          edition: string | null
          id: string
          isbn: string | null
          jurisdiction_id: string | null
          licensing_note: string | null
          metadata: NonNullable<Json>
          publisher: string | null
          secondary_role_note: string
          title: string
          topic: string | null
          updated_at: string
          year: number | null
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          book_type?: string
          catalog_url?: string | null
          created_at?: string
          edition?: string | null
          id?: string
          isbn?: string | null
          jurisdiction_id?: string | null
          licensing_note?: string | null
          metadata?: NonNullable<Json>
          publisher?: string | null
          secondary_role_note?: string
          title: string
          topic?: string | null
          updated_at?: string
          year?: number | null
        }
        Update: {
          author?: string | null
          book_type?: string
          catalog_url?: string | null
          created_at?: string
          edition?: string | null
          id?: string
          isbn?: string | null
          jurisdiction_id?: string | null
          licensing_note?: string | null
          metadata?: NonNullable<Json>
          publisher?: string | null
          secondary_role_note?: string
          title?: string
          topic?: string | null
          updated_at?: string
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "legal_books_jurisdiction_id_fkey"
            columns: ["jurisdiction_id"]
            isOneToOne: false
            referencedRelation: "jurisdictions"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_sources: {
        Row: {
          authority_weight: string | null
          base_url: string | null
          coverage_description: string | null
          created_at: string
          currentness_strategy: string | null
          id: string
          integration_status: string
          is_authentic: boolean | null
          is_official: boolean
          issuing_body: string | null
          jurisdiction_id: string | null
          metadata: NonNullable<Json>
          name: string
          source_role: string
          source_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          authority_weight?: string | null
          base_url?: string | null
          coverage_description?: string | null
          created_at?: string
          currentness_strategy?: string | null
          id?: string
          integration_status?: string
          is_authentic?: boolean | null
          is_official?: boolean
          issuing_body?: string | null
          jurisdiction_id?: string | null
          metadata?: NonNullable<Json>
          name: string
          source_role?: string
          source_type: string
          updated_at?: string
        }
        Update: {
          authority_weight?: string | null
          base_url?: string | null
          coverage_description?: string | null
          created_at?: string
          currentness_strategy?: string | null
          id?: string
          integration_status?: string
          is_authentic?: boolean | null
          is_official?: boolean
          issuing_body?: string | null
          jurisdiction_id?: string | null
          metadata?: NonNullable<Json>
          name?: string
          source_role?: string
          source_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "legal_sources_jurisdiction_id_fkey"
            columns: ["jurisdiction_id"]
            isOneToOne: false
            referencedRelation: "jurisdictions"
            referencedColumns: ["id"]
          },
        ]
      }
      merchant_audit_log: {
        Row: {
          action: string
          actor_id: string
          before_state: Json | null
          created_at: string
          detail: string | null
          id: string
          outcome: string
          requested_state: Json | null
          target: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          before_state?: Json | null
          created_at?: string
          detail?: string | null
          id?: string
          outcome: string
          requested_state?: Json | null
          target: string
        }
        Update: {
          action?: string
          actor_id?: string
          before_state?: Json | null
          created_at?: string
          detail?: string | null
          id?: string
          outcome?: string
          requested_state?: Json | null
          target?: string
        }
        Relationships: []
      }
      merchant_invites: {
        Row: {
          code_hash: string
          created_at: string
          created_by: string
          expires_at: string
          id: string
          label: string | null
          redeemed_at: string | null
          redeemed_by: string | null
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          created_at?: string
          created_by: string
          expires_at?: string
          id?: string
          label?: string | null
          redeemed_at?: string | null
          redeemed_by?: string | null
        }
        Update: {
          code_hash?: string
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          label?: string | null
          redeemed_at?: string | null
          redeemed_by?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          id: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      red_team_checks: {
        Row: {
          category: string
          created_at: string
          finding_id: string | null
          id: string
          issue_id: string
          prompt: string
          response: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          finding_id?: string | null
          id?: string
          issue_id: string
          prompt: string
          response?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          finding_id?: string | null
          id?: string
          issue_id?: string
          prompt?: string
          response?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "red_team_checks_finding_id_fkey"
            columns: ["finding_id"]
            isOneToOne: false
            referencedRelation: "findings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "red_team_checks_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: false
            referencedRelation: "issues"
            referencedColumns: ["id"]
          },
        ]
      }
      remedies_defenses: {
        Row: {
          created_at: string
          description: string | null
          due_date: string | null
          id: string
          issue_id: string
          kind: string
          legal_source_ids: string[]
          name: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          issue_id: string
          kind: string
          legal_source_ids?: string[]
          name: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          issue_id?: string
          kind?: string
          legal_source_ids?: string[]
          name?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "remedies_defenses_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: false
            referencedRelation: "issues"
            referencedColumns: ["id"]
          },
        ]
      }
      research_log: {
        Row: {
          created_at: string
          entry: string
          entry_type: string
          id: string
          issue_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entry: string
          entry_type?: string
          id?: string
          issue_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          entry?: string
          entry_type?: string
          id?: string
          issue_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "research_log_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: false
            referencedRelation: "issues"
            referencedColumns: ["id"]
          },
        ]
      }
      tw_account_preferences: {
        Row: {
          analytics_opt_in: boolean
          newsletter_opt_in: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          analytics_opt_in?: boolean
          newsletter_opt_in?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          analytics_opt_in?: boolean
          newsletter_opt_in?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      tw_case_prep_requests: {
        Row: {
          created_at: string
          documents: string
          goal: string
          id: string
          jurisdiction: string
          lawyer_profile_id: string | null
          questions: string
          share_consent_at: string | null
          status: string
          timeline: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          documents?: string
          goal?: string
          id?: string
          jurisdiction: string
          lawyer_profile_id?: string | null
          questions?: string
          share_consent_at?: string | null
          status?: string
          timeline?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          documents?: string
          goal?: string
          id?: string
          jurisdiction?: string
          lawyer_profile_id?: string | null
          questions?: string
          share_consent_at?: string | null
          status?: string
          timeline?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tw_case_prep_requests_lawyer_profile_id_fkey"
            columns: ["lawyer_profile_id"]
            isOneToOne: false
            referencedRelation: "tw_lawyer_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tw_deepdive_entitlements: {
        Row: {
          auth_user_id: string
          created_at: string
          expires_at: string | null
          granted_at: string
          offer: string
          order_gid: string
          revoked_at: string | null
          shopify_verified_at: string
          variant_gid: string
        }
        ComputedFields: never
        Insert: {
          auth_user_id: string
          created_at?: string
          expires_at?: string | null
          granted_at?: string
          offer?: string
          order_gid: string
          revoked_at?: string | null
          shopify_verified_at: string
          variant_gid: string
        }
        Update: {
          auth_user_id?: string
          created_at?: string
          expires_at?: string | null
          granted_at?: string
          offer?: string
          order_gid?: string
          revoked_at?: string | null
          shopify_verified_at?: string
          variant_gid?: string
        }
        Relationships: [
          {
            foreignKeyName: "tw_deepdive_entitlements_auth_user_id_fkey"
            columns: ["auth_user_id"]
            isOneToOne: false
            referencedRelation: "tw_shopify_customer_bindings"
            referencedColumns: ["auth_user_id"]
          },
        ]
      }
      tw_deepdive_followup_reservations: {
        Row: {
          auth_user_id: string
          order_gid: string
          reserved_at: string
          sequence: number
        }
        ComputedFields: never
        Insert: {
          auth_user_id: string
          order_gid: string
          reserved_at?: string
          sequence: number
        }
        Update: {
          auth_user_id?: string
          order_gid?: string
          reserved_at?: string
          sequence?: number
        }
        Relationships: [
          {
            foreignKeyName: "tw_deepdive_followup_reservation_owner_fk"
            columns: ["order_gid", "auth_user_id"]
            isOneToOne: false
            referencedRelation: "tw_deepdive_entitlements"
            referencedColumns: ["order_gid", "auth_user_id"]
          },
        ]
      }
      tw_deepdive_followups: {
        Row: {
          answer: string
          auth_user_id: string
          created_at: string
          id: string
          order_gid: string
          question: string
          sequence: number
          uncertainties: string[]
        }
        ComputedFields: never
        Insert: {
          answer: string
          auth_user_id: string
          created_at?: string
          id?: string
          order_gid: string
          question: string
          sequence: number
          uncertainties?: string[]
        }
        Update: {
          answer?: string
          auth_user_id?: string
          created_at?: string
          id?: string
          order_gid?: string
          question?: string
          sequence?: number
          uncertainties?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "tw_deepdive_followup_owner_fk"
            columns: ["order_gid", "auth_user_id"]
            isOneToOne: false
            referencedRelation: "tw_deepdive_entitlements"
            referencedColumns: ["order_gid", "auth_user_id"]
          },
          {
            foreignKeyName: "tw_deepdive_followup_slot_fk"
            columns: ["order_gid", "sequence"]
            isOneToOne: true
            referencedRelation: "tw_deepdive_followup_reservations"
            referencedColumns: ["order_gid", "sequence"]
          },
        ]
      }
      tw_deepdive_generation_reservations: {
        Row: {
          auth_user_id: string
          order_gid: string
          reserved_at: string
        }
        ComputedFields: never
        Insert: {
          auth_user_id: string
          order_gid: string
          reserved_at?: string
        }
        Update: {
          auth_user_id?: string
          order_gid?: string
          reserved_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tw_deepdive_generation_owner_fk"
            columns: ["order_gid", "auth_user_id"]
            isOneToOne: false
            referencedRelation: "tw_deepdive_entitlements"
            referencedColumns: ["order_gid", "auth_user_id"]
          },
          {
            foreignKeyName: "tw_deepdive_generation_reservations_order_gid_fkey"
            columns: ["order_gid"]
            isOneToOne: true
            referencedRelation: "tw_deepdive_entitlements"
            referencedColumns: ["order_gid"]
          },
        ]
      }
      tw_deepdive_report_locations: {
        Row: {
          auth_user_id: string
          created_at: string
          followups_through: number
          media_type: string
          order_gid: string
          private_storage_key: string
          version: number
        }
        ComputedFields: never
        Insert: {
          auth_user_id: string
          created_at?: string
          followups_through?: number
          media_type: string
          order_gid: string
          private_storage_key: string
          version: number
        }
        Update: {
          auth_user_id?: string
          created_at?: string
          followups_through?: number
          media_type?: string
          order_gid?: string
          private_storage_key?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "tw_deepdive_report_owner_fk"
            columns: ["order_gid", "auth_user_id"]
            isOneToOne: false
            referencedRelation: "tw_deepdive_entitlements"
            referencedColumns: ["order_gid", "auth_user_id"]
          },
        ]
      }
      tw_inquiries: {
        Row: {
          category: string
          client_name: string
          contact_email: string | null
          contact_phone: string | null
          converted_issue_id: string | null
          created_at: string
          deadline_date: string | null
          epistemic_status: string
          id: string
          jurisdiction: string | null
          status: string
          summary: string
          updated_at: string
          urgency: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          client_name: string
          contact_email?: string | null
          contact_phone?: string | null
          converted_issue_id?: string | null
          created_at?: string
          deadline_date?: string | null
          epistemic_status?: string
          id?: string
          jurisdiction?: string | null
          status?: string
          summary: string
          updated_at?: string
          urgency?: string
          user_id: string
        }
        Update: {
          category?: string
          client_name?: string
          contact_email?: string | null
          contact_phone?: string | null
          converted_issue_id?: string | null
          created_at?: string
          deadline_date?: string | null
          epistemic_status?: string
          id?: string
          jurisdiction?: string | null
          status?: string
          summary?: string
          updated_at?: string
          urgency?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tw_inquiries_converted_issue_id_fkey"
            columns: ["converted_issue_id"]
            isOneToOne: false
            referencedRelation: "issues"
            referencedColumns: ["id"]
          },
        ]
      }
      tw_jurisdiction_service_reviews: {
        Row: {
          authority_url: string
          created_at: string
          fee_share_enabled: boolean
          id: string
          jurisdiction: string
          program: string
          review_note: string
          reviewed_at: string | null
        }
        ComputedFields: never
        Insert: {
          authority_url: string
          created_at?: string
          fee_share_enabled?: boolean
          id?: string
          jurisdiction: string
          program: string
          review_note?: string
          reviewed_at?: string | null
        }
        Update: {
          authority_url?: string
          created_at?: string
          fee_share_enabled?: boolean
          id?: string
          jurisdiction?: string
          program?: string
          review_note?: string
          reviewed_at?: string | null
        }
        Relationships: []
      }
      tw_lawyer_profiles: {
        Row: {
          created_at: string
          currency: string
          display_name: string
          exclusions: string
          id: string
          jurisdiction: string
          launch_hold: boolean
          payment_url: string
          practice_areas: string
          scope: string
          session_price_cents: number
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency?: string
          display_name: string
          exclusions: string
          id?: string
          jurisdiction: string
          launch_hold?: boolean
          payment_url: string
          practice_areas: string
          scope: string
          session_price_cents: number
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          currency?: string
          display_name?: string
          exclusions?: string
          id?: string
          jurisdiction?: string
          launch_hold?: boolean
          payment_url?: string
          practice_areas?: string
          scope?: string
          session_price_cents?: number
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      tw_order_reports: {
        Row: {
          analysis_id: string | null
          byte_size: number | null
          claim_nonce: string
          created_at: string
          failure_reason: string | null
          offers: string[]
          order_created_at: string
          order_gid: string
          order_name: string
          private_storage_key: string | null
          ready_at: string | null
          revoked_at: string | null
          shopify_verified_at: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          analysis_id?: string | null
          byte_size?: number | null
          claim_nonce: string
          created_at?: string
          failure_reason?: string | null
          offers: string[]
          order_created_at: string
          order_gid: string
          order_name: string
          private_storage_key?: string | null
          ready_at?: string | null
          revoked_at?: string | null
          shopify_verified_at: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          analysis_id?: string | null
          byte_size?: number | null
          claim_nonce?: string
          created_at?: string
          failure_reason?: string | null
          offers?: string[]
          order_created_at?: string
          order_gid?: string
          order_name?: string
          private_storage_key?: string | null
          ready_at?: string | null
          revoked_at?: string | null
          shopify_verified_at?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tw_order_reports_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "tw_saved_analyses"
            referencedColumns: ["id"]
          },
        ]
      }
      tw_premium_entitlements: {
        Row: {
          auth_user_id: string
          created_at: string
          expires_at: string | null
          granted_at: string
          offer: string
          order_gid: string
          revoked_at: string | null
          shopify_verified_at: string
          variant_gid: string
        }
        ComputedFields: never
        Insert: {
          auth_user_id: string
          created_at?: string
          expires_at?: string | null
          granted_at?: string
          offer?: string
          order_gid: string
          revoked_at?: string | null
          shopify_verified_at: string
          variant_gid: string
        }
        Update: {
          auth_user_id?: string
          created_at?: string
          expires_at?: string | null
          granted_at?: string
          offer?: string
          order_gid?: string
          revoked_at?: string | null
          shopify_verified_at?: string
          variant_gid?: string
        }
        Relationships: [
          {
            foreignKeyName: "tw_premium_entitlements_auth_user_id_fkey"
            columns: ["auth_user_id"]
            isOneToOne: false
            referencedRelation: "tw_shopify_customer_bindings"
            referencedColumns: ["auth_user_id"]
          },
        ]
      }
      tw_premium_provenance: {
        Row: {
          auth_user_id: string
          context_note: string | null
          created_at: string
          document_title: string | null
          document_type: string | null
          generated_at: string | null
          id: string
          issuer: string | null
          kind: string
          order_gid: string
          report_version: number | null
          round: number
          seq: number
          text_chars: number | null
        }
        ComputedFields: never
        Insert: {
          auth_user_id: string
          context_note?: string | null
          created_at?: string
          document_title?: string | null
          document_type?: string | null
          generated_at?: string | null
          id?: string
          issuer?: string | null
          kind: string
          order_gid: string
          report_version?: number | null
          round: number
          seq?: never
          text_chars?: number | null
        }
        Update: {
          auth_user_id?: string
          context_note?: string | null
          created_at?: string
          document_title?: string | null
          document_type?: string | null
          generated_at?: string | null
          id?: string
          issuer?: string | null
          kind?: string
          order_gid?: string
          report_version?: number | null
          round?: number
          seq?: never
          text_chars?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "tw_premium_provenance_owner_fk"
            columns: ["order_gid", "auth_user_id"]
            isOneToOne: false
            referencedRelation: "tw_premium_entitlements"
            referencedColumns: ["order_gid", "auth_user_id"]
          },
        ]
      }
      tw_premium_report_locations: {
        Row: {
          auth_user_id: string
          created_at: string
          media_type: string
          order_gid: string
          private_storage_key: string
          round: number
          scope: string
          version: number
        }
        ComputedFields: never
        Insert: {
          auth_user_id: string
          created_at?: string
          media_type: string
          order_gid: string
          private_storage_key: string
          round: number
          scope: string
          version: number
        }
        Update: {
          auth_user_id?: string
          created_at?: string
          media_type?: string
          order_gid?: string
          private_storage_key?: string
          round?: number
          scope?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "tw_premium_report_owner_fk"
            columns: ["order_gid", "auth_user_id"]
            isOneToOne: false
            referencedRelation: "tw_premium_entitlements"
            referencedColumns: ["order_gid", "auth_user_id"]
          },
        ]
      }
      tw_premium_round_reservations: {
        Row: {
          auth_user_id: string
          order_gid: string
          reserved_at: string
          round: number
        }
        ComputedFields: never
        Insert: {
          auth_user_id: string
          order_gid: string
          reserved_at?: string
          round: number
        }
        Update: {
          auth_user_id?: string
          order_gid?: string
          reserved_at?: string
          round?: number
        }
        Relationships: [
          {
            foreignKeyName: "tw_premium_round_reservation_owner_fk"
            columns: ["order_gid", "auth_user_id"]
            isOneToOne: false
            referencedRelation: "tw_premium_entitlements"
            referencedColumns: ["order_gid", "auth_user_id"]
          },
        ]
      }
      tw_premium_rounds: {
        Row: {
          auth_user_id: string
          context_note: string | null
          created_at: string
          document_title: string
          document_type: string
          generated_at: string
          id: string
          issuer: string
          jurisdiction_detail: string
          jurisdiction_type: string
          order_gid: string
          received_date: string
          report_version: number
          round: number
          text_chars: number
        }
        ComputedFields: never
        Insert: {
          auth_user_id: string
          context_note?: string | null
          created_at?: string
          document_title?: string
          document_type?: string
          generated_at: string
          id?: string
          issuer?: string
          jurisdiction_detail?: string
          jurisdiction_type?: string
          order_gid: string
          received_date?: string
          report_version: number
          round: number
          text_chars: number
        }
        Update: {
          auth_user_id?: string
          context_note?: string | null
          created_at?: string
          document_title?: string
          document_type?: string
          generated_at?: string
          id?: string
          issuer?: string
          jurisdiction_detail?: string
          jurisdiction_type?: string
          order_gid?: string
          received_date?: string
          report_version?: number
          round?: number
          text_chars?: number
        }
        Relationships: [
          {
            foreignKeyName: "tw_premium_round_owner_fk"
            columns: ["order_gid", "auth_user_id"]
            isOneToOne: false
            referencedRelation: "tw_premium_entitlements"
            referencedColumns: ["order_gid", "auth_user_id"]
          },
          {
            foreignKeyName: "tw_premium_round_slot_fk"
            columns: ["order_gid", "round"]
            isOneToOne: true
            referencedRelation: "tw_premium_round_reservations"
            referencedColumns: ["order_gid", "round"]
          },
        ]
      }
      tw_purchase_claims: {
        Row: {
          analysis_id: string
          consumed_order_gid: string | null
          created_at: string
          expires_at: string
          nonce: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          consumed_order_gid?: string | null
          created_at?: string
          expires_at: string
          nonce: string
          user_id: string
        }
        Update: {
          analysis_id?: string
          consumed_order_gid?: string | null
          created_at?: string
          expires_at?: string
          nonce?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tw_purchase_claims_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "tw_saved_analyses"
            referencedColumns: ["id"]
          },
        ]
      }
      tw_saved_analyses: {
        Row: {
          created_at: string
          id: string
          metadata: NonNullable<Json>
          result: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          metadata: NonNullable<Json>
          result: NonNullable<Json>
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          result?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      tw_shopify_customer_bindings: {
        Row: {
          auth_user_id: string
          created_at: string
          shopify_customer_gid: string
          verification_method: string
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          auth_user_id: string
          created_at?: string
          shopify_customer_gid: string
          verification_method: string
          verified_at: string
        }
        Update: {
          auth_user_id?: string
          created_at?: string
          shopify_customer_gid?: string
          verification_method?: string
          verified_at?: string
        }
        Relationships: []
      }
      tw_snapshot_entitlements: {
        Row: {
          auth_user_id: string
          created_at: string
          expires_at: string | null
          granted_at: string
          offer: string
          order_gid: string
          revoked_at: string | null
          shopify_verified_at: string
          variant_gid: string
        }
        ComputedFields: never
        Insert: {
          auth_user_id: string
          created_at?: string
          expires_at?: string | null
          granted_at?: string
          offer?: string
          order_gid: string
          revoked_at?: string | null
          shopify_verified_at: string
          variant_gid: string
        }
        Update: {
          auth_user_id?: string
          created_at?: string
          expires_at?: string | null
          granted_at?: string
          offer?: string
          order_gid?: string
          revoked_at?: string | null
          shopify_verified_at?: string
          variant_gid?: string
        }
        Relationships: [
          {
            foreignKeyName: "tw_snapshot_entitlements_auth_user_id_fkey"
            columns: ["auth_user_id"]
            isOneToOne: false
            referencedRelation: "tw_shopify_customer_bindings"
            referencedColumns: ["auth_user_id"]
          },
        ]
      }
      tw_snapshot_generation_reservations: {
        Row: {
          auth_user_id: string
          order_gid: string
          reserved_at: string
        }
        ComputedFields: never
        Insert: {
          auth_user_id: string
          order_gid: string
          reserved_at?: string
        }
        Update: {
          auth_user_id?: string
          order_gid?: string
          reserved_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tw_snapshot_generation_owner_fk"
            columns: ["order_gid", "auth_user_id"]
            isOneToOne: false
            referencedRelation: "tw_snapshot_entitlements"
            referencedColumns: ["order_gid", "auth_user_id"]
          },
          {
            foreignKeyName: "tw_snapshot_generation_reservations_order_gid_fkey"
            columns: ["order_gid"]
            isOneToOne: true
            referencedRelation: "tw_snapshot_entitlements"
            referencedColumns: ["order_gid"]
          },
        ]
      }
      tw_snapshot_report_locations: {
        Row: {
          auth_user_id: string
          created_at: string
          media_type: string
          order_gid: string
          private_storage_key: string
        }
        ComputedFields: never
        Insert: {
          auth_user_id: string
          created_at?: string
          media_type: string
          order_gid: string
          private_storage_key: string
        }
        Update: {
          auth_user_id?: string
          created_at?: string
          media_type?: string
          order_gid?: string
          private_storage_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "tw_snapshot_report_owner_fk"
            columns: ["order_gid", "auth_user_id"]
            isOneToOne: false
            referencedRelation: "tw_snapshot_entitlements"
            referencedColumns: ["order_gid", "auth_user_id"]
          },
        ]
      }
      tw_workspace_activity: {
        Row: {
          activity_day: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activity_day?: string
          user_id: string
        }
        Update: {
          activity_day?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      create_merchant_invite: { Args: { _label: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      redeem_merchant_invite: { Args: { _code: string }; Returns: boolean }
      tw_claim_deepdive_followup: {
        Args: { p_auth_user_id: string; p_order_gid: string }
        Returns: number
      }
      tw_claim_premium_round: {
        Args: { p_auth_user_id: string; p_order_gid: string }
        Returns: number
      }
      tw_reserve_deepdive_generation: {
        Args: { p_auth_user_id: string; p_order_gid: string }
        Returns: boolean
      }
      tw_reserve_snapshot_generation: {
        Args: { p_auth_user_id: string; p_order_gid: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "merchant"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["merchant"],
    },
  },
} as const
