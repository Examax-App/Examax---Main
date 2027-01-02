// Generated from the examax-dev project by the supabase-dev MCP server's generate_typescript_types (docs/database/SCHEMA.md §12). Do not edit by hand.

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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      activity_events: {
        Row: {
          created_at: string
          detail: string | null
          exam_profile_id: string | null
          href: string | null
          id: string
          kind: string
          subject_id: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail?: string | null
          exam_profile_id?: string | null
          href?: string | null
          id?: string
          kind: string
          subject_id?: string | null
          title: string
          user_id: string
        }
        Update: {
          created_at?: string
          detail?: string | null
          exam_profile_id?: string | null
          href?: string | null
          id?: string
          kind?: string
          subject_id?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_events_exam_profile_id_user_id_fkey"
            columns: ["exam_profile_id", "user_id"]
            isOneToOne: false
            referencedRelation: "exam_profiles"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "activity_events_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_chats: {
        Row: {
          agent_id: string | null
          context_budget: number
          context_session_task_id: string | null
          context_used: number
          created_at: string
          exam_profile_id: string | null
          history_access: string | null
          id: string
          purpose: string | null
          refusals: number
          session_closed_at: string | null
          session_started_at: string | null
          summary: string | null
          summary_upto: number
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          context_budget: number
          context_session_task_id?: string | null
          context_used?: number
          created_at?: string
          exam_profile_id?: string | null
          history_access?: string | null
          id?: string
          purpose?: string | null
          refusals?: number
          session_closed_at?: string | null
          session_started_at?: string | null
          summary?: string | null
          summary_upto?: number
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          agent_id?: string | null
          context_budget?: number
          context_session_task_id?: string | null
          context_used?: number
          created_at?: string
          exam_profile_id?: string | null
          history_access?: string | null
          id?: string
          purpose?: string | null
          refusals?: number
          session_closed_at?: string | null
          session_started_at?: string | null
          summary?: string | null
          summary_upto?: number
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_chats_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "tutor_agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_chats_context_session_task_id_fkey"
            columns: ["context_session_task_id"]
            isOneToOne: false
            referencedRelation: "session_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_chats_exam_profile_id_user_id_fkey"
            columns: ["exam_profile_id", "user_id"]
            isOneToOne: false
            referencedRelation: "exam_profiles"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "ai_chats_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_messages: {
        Row: {
          action: Json | null
          action_state: string | null
          attachments: Json | null
          chat_id: string
          content: string
          created_at: string
          feedback: string | null
          id: string
          reported: string | null
          role: string
          steps: string[] | null
          suggestions: string[] | null
          tokens_est: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action?: Json | null
          action_state?: string | null
          attachments?: Json | null
          chat_id: string
          content: string
          created_at?: string
          feedback?: string | null
          id?: string
          reported?: string | null
          role: string
          steps?: string[] | null
          suggestions?: string[] | null
          tokens_est?: number
          user_id: string
        }
        Update: {
          action?: Json | null
          action_state?: string | null
          attachments?: Json | null
          chat_id?: string
          content?: string
          created_at?: string
          feedback?: string | null
          id?: string
          reported?: string | null
          role?: string
          steps?: string[] | null
          suggestions?: string[] | null
          tokens_est?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "ai_chats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_messages_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_usage_daily: {
        Row: {
          created_at: string
          day: string
          sessions_used: number
          stops_undone: number
          tokens_used: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: string
          sessions_used?: number
          stops_undone?: number
          tokens_used?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          day?: string
          sessions_used?: number
          stops_undone?: number
          tokens_used?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_daily_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      attempts: {
        Row: {
          answer: NonNullable<Json>
          answer_raw: string | null
          correct: boolean | null
          created_at: string
          hints_used: number
          id: string
          is_first: boolean
          marked_by: string | null
          points: number | null
          session_id: string
          session_task_id: string
          status: Database["public"]["Enums"]["attempt_status"]
          task_id: string
          time_ms: number | null
          try_number: number
          tutor_used: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answer: NonNullable<Json>
          answer_raw?: string | null
          correct?: boolean | null
          created_at?: string
          hints_used?: number
          id?: string
          is_first?: boolean
          marked_by?: string | null
          points?: number | null
          session_id: string
          session_task_id: string
          status: Database["public"]["Enums"]["attempt_status"]
          task_id: string
          time_ms?: number | null
          try_number: number
          tutor_used?: boolean
          user_id: string
        }
        Update: {
          answer?: NonNullable<Json>
          answer_raw?: string | null
          correct?: boolean | null
          created_at?: string
          hints_used?: number
          id?: string
          is_first?: boolean
          marked_by?: string | null
          points?: number | null
          session_id?: string
          session_task_id?: string
          status?: Database["public"]["Enums"]["attempt_status"]
          task_id?: string
          time_ms?: number | null
          try_number?: number
          tutor_used?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attempts_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "training_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attempts_session_task_id_fkey"
            columns: ["session_task_id"]
            isOneToOne: false
            referencedRelation: "session_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attempts_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attempts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_customers: {
        Row: {
          created_at: string
          stripe_customer_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          stripe_customer_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          stripe_customer_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      exam_profiles: {
        Row: {
          confidence: number
          created_at: string
          exam_date: string
          exam_kind: string
          extended_subject: string | null
          id: string
          level: string | null
          pace: number
          subjects: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          confidence: number
          created_at?: string
          exam_date: string
          exam_kind: string
          extended_subject?: string | null
          id?: string
          level?: string | null
          pace: number
          subjects: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          confidence?: number
          created_at?: string
          exam_date?: string
          exam_kind?: string
          extended_subject?: string | null
          id?: string
          level?: string | null
          pace?: number
          subjects?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      exams: {
        Row: {
          code: string
          created_at: string
          has_papers: boolean
          id: string
          kind: string
          level: string | null
          name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          has_papers: boolean
          id?: string
          kind: string
          level?: string | null
          name: string
          sort_order: number
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          has_papers?: boolean
          id?: string
          kind?: string
          level?: string | null
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string
          category: string
          cleared_at: string | null
          created_at: string
          email_at: string | null
          email_tries: number
          email_waiting: boolean
          href: string | null
          id: string
          push_at: string | null
          push_tries: number
          push_waiting: boolean
          read_at: string | null
          slot: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          category: string
          cleared_at?: string | null
          created_at?: string
          email_at?: string | null
          email_tries?: number
          email_waiting?: boolean
          href?: string | null
          id?: string
          push_at?: string | null
          push_tries?: number
          push_waiting?: boolean
          read_at?: string | null
          slot: string
          title: string
          user_id: string
        }
        Update: {
          body?: string
          category?: string
          cleared_at?: string | null
          created_at?: string
          email_at?: string | null
          email_tries?: number
          email_waiting?: boolean
          href?: string | null
          id?: string
          push_at?: string | null
          push_tries?: number
          push_waiting?: boolean
          read_at?: string | null
          slot?: string
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      paper_documents: {
        Row: {
          cke_code: string | null
          created_at: string
          id: string
          kind: string
          paper_id: string
          part: number | null
          sort_order: number
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          cke_code?: string | null
          created_at?: string
          id?: string
          kind: string
          paper_id: string
          part?: number | null
          sort_order?: number
          updated_at?: string
          url: string
        }
        Update: {
          cke_code?: string | null
          created_at?: string
          id?: string
          kind?: string
          paper_id?: string
          part?: number | null
          sort_order?: number
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "paper_documents_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "papers"
            referencedColumns: ["id"]
          },
        ]
      }
      papers: {
        Row: {
          calculator: boolean
          cke_code: string | null
          created_at: string
          exam_id: string
          formula_sheet: boolean
          held_on: string | null
          id: string
          minutes: number | null
          points_total: number | null
          published_at: string | null
          session: Database["public"]["Enums"]["paper_session"]
          slug: string
          source_kind: string
          status: Database["public"]["Enums"]["task_status"]
          subject_id: string
          syllabus_version_id: string
          updated_at: string
          year: number
        }
        ComputedFields: never
        Insert: {
          calculator: boolean
          cke_code?: string | null
          created_at?: string
          exam_id: string
          formula_sheet: boolean
          held_on?: string | null
          id?: string
          minutes?: number | null
          points_total?: number | null
          published_at?: string | null
          session: Database["public"]["Enums"]["paper_session"]
          slug: string
          source_kind?: string
          status?: Database["public"]["Enums"]["task_status"]
          subject_id: string
          syllabus_version_id: string
          updated_at?: string
          year: number
        }
        Update: {
          calculator?: boolean
          cke_code?: string | null
          created_at?: string
          exam_id?: string
          formula_sheet?: boolean
          held_on?: string | null
          id?: string
          minutes?: number | null
          points_total?: number | null
          published_at?: string | null
          session?: Database["public"]["Enums"]["paper_session"]
          slug?: string
          source_kind?: string
          status?: Database["public"]["Enums"]["task_status"]
          subject_id?: string
          syllabus_version_id?: string
          updated_at?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "papers_exam_id_fkey"
            columns: ["exam_id"]
            isOneToOne: false
            referencedRelation: "exams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "papers_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "papers_syllabus_version_id_fkey"
            columns: ["syllabus_version_id"]
            isOneToOne: false
            referencedRelation: "syllabus_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_templates: {
        Row: {
          created_at: string
          exam_profile_id: string | null
          filters: NonNullable<Json>
          id: string
          mode: Database["public"]["Enums"]["session_mode"]
          planned_at: string | null
          planned_repeat: string | null
          runs: number
          subject_id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exam_profile_id?: string | null
          filters?: NonNullable<Json>
          id?: string
          mode: Database["public"]["Enums"]["session_mode"]
          planned_at?: string | null
          planned_repeat?: string | null
          runs?: number
          subject_id: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          exam_profile_id?: string | null
          filters?: NonNullable<Json>
          id?: string
          mode?: Database["public"]["Enums"]["session_mode"]
          planned_at?: string | null
          planned_repeat?: string | null
          runs?: number
          subject_id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "practice_templates_exam_profile_id_user_id_fkey"
            columns: ["exam_profile_id", "user_id"]
            isOneToOne: false
            referencedRelation: "exam_profiles"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "practice_templates_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_templates_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          active_exam_profile_id: string | null
          avatar_path: string | null
          created_at: string
          first_name: string | null
          id: string
          last_name: string | null
          onboarding_draft: Json | null
          onboarding_state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_exam_profile_id?: string | null
          avatar_path?: string | null
          created_at?: string
          first_name?: string | null
          id: string
          last_name?: string | null
          onboarding_draft?: Json | null
          onboarding_state?: string
          updated_at?: string
        }
        Update: {
          active_exam_profile_id?: string | null
          avatar_path?: string | null
          created_at?: string
          first_name?: string | null
          id?: string
          last_name?: string | null
          onboarding_draft?: Json | null
          onboarding_state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_active_exam_profile_id_fkey"
            columns: ["active_exam_profile_id"]
            isOneToOne: false
            referencedRelation: "exam_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      requirements: {
        Row: {
          code: string
          created_at: string
          description: string
          id: string
          parent_id: string | null
          sort_order: number
          subject_id: string
          syllabus_version_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          description: string
          id?: string
          parent_id?: string | null
          sort_order?: number
          subject_id: string
          syllabus_version_id: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string
          id?: string
          parent_id?: string | null
          sort_order?: number
          subject_id?: string
          syllabus_version_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "requirements_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "requirements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requirements_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requirements_syllabus_version_id_fkey"
            columns: ["syllabus_version_id"]
            isOneToOne: false
            referencedRelation: "syllabus_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_tasks: {
        Row: {
          created_at: string
          note: string | null
          task_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          note?: string | null
          task_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          note?: string | null
          task_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_tasks_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_tasks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      session_tasks: {
        Row: {
          added: boolean
          created_at: string
          delivered_at: string | null
          draft_text: string | null
          flagged: boolean
          hints_used: number
          id: string
          marks: Json | null
          position: number
          revealed_at: string | null
          session_id: string
          task_id: string
          tries: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          added?: boolean
          created_at?: string
          delivered_at?: string | null
          draft_text?: string | null
          flagged?: boolean
          hints_used?: number
          id?: string
          marks?: Json | null
          position: number
          revealed_at?: string | null
          session_id: string
          task_id: string
          tries?: number
          updated_at?: string
        }
        Update: {
          added?: boolean
          created_at?: string
          delivered_at?: string | null
          draft_text?: string | null
          flagged?: boolean
          hints_used?: number
          id?: string
          marks?: Json | null
          position?: number
          revealed_at?: string | null
          session_id?: string
          task_id?: string
          tries?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_tasks_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "training_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_tasks_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      simulation_notes: {
        Row: {
          created_at: string
          id: string
          session_task_id: string
          text: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          session_task_id: string
          text: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          session_task_id?: string
          text?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "simulation_notes_session_task_id_fkey"
            columns: ["session_task_id"]
            isOneToOne: false
            referencedRelation: "session_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "simulation_notes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      stripe_events: {
        Row: {
          id: string
          received_at: string
          type: string
        }
        ComputedFields: never
        Insert: {
          id: string
          received_at?: string
          type: string
        }
        Update: {
          id?: string
          received_at?: string
          type?: string
        }
        Relationships: []
      }
      subjects: {
        Row: {
          code: string
          created_at: string
          id: string
          name: string
          sort_order: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          name: string
          sort_order: number
          status: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean
          current_period_end: string | null
          id: string
          next_period: string | null
          next_plan: string | null
          period: string
          plan: string
          price_id: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancel_at_period_end?: boolean
          current_period_end?: string | null
          id: string
          next_period?: string | null
          next_plan?: string | null
          period: string
          plan: string
          price_id: string
          status: string
          updated_at?: string
          user_id: string
        }
        Update: {
          cancel_at_period_end?: boolean
          current_period_end?: string | null
          id?: string
          next_period?: string | null
          next_plan?: string | null
          period?: string
          plan?: string
          price_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      syllabus_versions: {
        Row: {
          code: string
          created_at: string
          exam_kind: string
          id: string
          name: string
          updated_at: string
          valid_from_year: number
          valid_to_year: number | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          exam_kind: string
          id?: string
          name: string
          updated_at?: string
          valid_from_year: number
          valid_to_year?: number | null
        }
        Update: {
          code?: string
          created_at?: string
          exam_kind?: string
          id?: string
          name?: string
          updated_at?: string
          valid_from_year?: number
          valid_to_year?: number | null
        }
        Relationships: []
      }
      task_assets: {
        Row: {
          alt: string
          created_at: string
          height: number | null
          id: string
          kind: string
          position: number
          storage_path: string
          task_id: string
          updated_at: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          alt: string
          created_at?: string
          height?: number | null
          id?: string
          kind?: string
          position: number
          storage_path: string
          task_id: string
          updated_at?: string
          width?: number | null
        }
        Update: {
          alt?: string
          created_at?: string
          height?: number | null
          id?: string
          kind?: string
          position?: number
          storage_path?: string
          task_id?: string
          updated_at?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "task_assets_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_explanations: {
        Row: {
          created_at: string
          explanation_md: string | null
          hints: string[]
          mistakes: string[]
          next_time_md: string | null
          option_mistakes: NonNullable<Json>
          status: Database["public"]["Enums"]["task_status"]
          steps: string[]
          task_id: string
          tutor_notes: Json | null
          updated_at: string
          why_md: string | null
          written_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          explanation_md?: string | null
          hints: string[]
          mistakes?: string[]
          next_time_md?: string | null
          option_mistakes?: NonNullable<Json>
          status?: Database["public"]["Enums"]["task_status"]
          steps: string[]
          task_id: string
          tutor_notes?: Json | null
          updated_at?: string
          why_md?: string | null
          written_by?: string
        }
        Update: {
          created_at?: string
          explanation_md?: string | null
          hints?: string[]
          mistakes?: string[]
          next_time_md?: string | null
          option_mistakes?: NonNullable<Json>
          status?: Database["public"]["Enums"]["task_status"]
          steps?: string[]
          task_id?: string
          tutor_notes?: Json | null
          updated_at?: string
          why_md?: string | null
          written_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_explanations_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_group_assets: {
        Row: {
          alt: string
          created_at: string
          group_id: string
          height: number | null
          id: string
          kind: string
          position: number
          storage_path: string
          updated_at: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          alt: string
          created_at?: string
          group_id: string
          height?: number | null
          id?: string
          kind?: string
          position: number
          storage_path: string
          updated_at?: string
          width?: number | null
        }
        Update: {
          alt?: string
          created_at?: string
          group_id?: string
          height?: number | null
          id?: string
          kind?: string
          position?: number
          storage_path?: string
          updated_at?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "task_group_assets_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "task_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      task_group_transcripts: {
        Row: {
          created_at: string
          group_id: string
          transcript_md: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          transcript_md: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          group_id?: string
          transcript_md?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_group_transcripts_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: true
            referencedRelation: "task_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      task_groups: {
        Row: {
          created_at: string
          id: string
          intro_md: string
          label: string
          paper_id: string
          source_regions: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          intro_md: string
          label: string
          paper_id: string
          source_regions: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          intro_md?: string
          label?: string
          paper_id?: string
          source_regions?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_groups_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "papers"
            referencedColumns: ["id"]
          },
        ]
      }
      task_requirements: {
        Row: {
          created_at: string
          requirement_id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          requirement_id: string
          task_id: string
        }
        Update: {
          created_at?: string
          requirement_id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_requirements_requirement_id_fkey"
            columns: ["requirement_id"]
            isOneToOne: false
            referencedRelation: "requirements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_requirements_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_solutions: {
        Row: {
          answer: NonNullable<Json>
          created_at: string
          criteria: Json | null
          official_solution_md: string | null
          task_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answer: NonNullable<Json>
          created_at?: string
          criteria?: Json | null
          official_solution_md?: string | null
          task_id: string
          updated_at?: string
        }
        Update: {
          answer?: NonNullable<Json>
          created_at?: string
          criteria?: Json | null
          official_solution_md?: string | null
          task_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_solutions_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_topics: {
        Row: {
          created_at: string
          is_primary: boolean
          tagged_by: string
          task_id: string
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          is_primary?: boolean
          tagged_by: string
          task_id: string
          topic_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          is_primary?: boolean
          tagged_by?: string
          task_id?: string
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_topics_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          answer_spec: Json | null
          audit_reason: string | null
          checks: Json | null
          choices: Json | null
          content_md: string
          created_at: string
          difficulty: string
          duplicate_of: string | null
          facility: number | null
          group_id: string | null
          id: string
          max_points: number
          number: string
          outside_requirements: string | null
          paper_id: string
          published_at: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          search_tsv: unknown
          source_page: number
          source_regions: NonNullable<Json>
          status: Database["public"]["Enums"]["task_status"]
          type: Database["public"]["Enums"]["task_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answer_spec?: Json | null
          audit_reason?: string | null
          checks?: Json | null
          choices?: Json | null
          content_md: string
          created_at?: string
          difficulty?: string
          duplicate_of?: string | null
          facility?: number | null
          group_id?: string | null
          id?: string
          max_points: number
          number: string
          outside_requirements?: string | null
          paper_id: string
          published_at?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          search_tsv?: never
          source_page: number
          source_regions: NonNullable<Json>
          status?: Database["public"]["Enums"]["task_status"]
          type: Database["public"]["Enums"]["task_type"]
          updated_at?: string
        }
        Update: {
          answer_spec?: Json | null
          audit_reason?: string | null
          checks?: Json | null
          choices?: Json | null
          content_md?: string
          created_at?: string
          difficulty?: string
          duplicate_of?: string | null
          facility?: number | null
          group_id?: string | null
          id?: string
          max_points?: number
          number?: string
          outside_requirements?: string | null
          paper_id?: string
          published_at?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          search_tsv?: never
          source_page?: number
          source_regions?: NonNullable<Json>
          status?: Database["public"]["Enums"]["task_status"]
          type?: Database["public"]["Enums"]["task_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_duplicate_of_fkey"
            columns: ["duplicate_of"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "task_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "papers"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_exams: {
        Row: {
          created_at: string
          exam_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exam_id: string
          topic_id: string
        }
        Update: {
          created_at?: string
          exam_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_exams_exam_id_fkey"
            columns: ["exam_id"]
            isOneToOne: false
            referencedRelation: "exams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_exams_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topics: {
        Row: {
          created_at: string
          description: string | null
          id: string
          key: string
          kind: string
          name: string
          parent_id: string | null
          slug: string
          sort_order: number
          subject_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          key: string
          kind: string
          name: string
          parent_id?: string | null
          slug: string
          sort_order: number
          subject_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          key?: string
          kind?: string
          name?: string
          parent_id?: string | null
          slug?: string
          sort_order?: number
          subject_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "topics_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topics_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      training_sessions: {
        Row: {
          created_at: string
          current_position: number
          deadline: string | null
          elapsed_ms: number
          exam_profile_id: string | null
          filters: NonNullable<Json>
          finished_at: string | null
          id: string
          kind: Database["public"]["Enums"]["session_kind"]
          mode: Database["public"]["Enums"]["session_mode"]
          origin: string
          paper_id: string | null
          profile_removed_at: string | null
          reason: string | null
          started_at: string
          status: Database["public"]["Enums"]["session_status"]
          subject_id: string
          template_id: string | null
          title: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_position?: number
          deadline?: string | null
          elapsed_ms?: number
          exam_profile_id?: string | null
          filters?: NonNullable<Json>
          finished_at?: string | null
          id?: string
          kind: Database["public"]["Enums"]["session_kind"]
          mode: Database["public"]["Enums"]["session_mode"]
          origin?: string
          paper_id?: string | null
          profile_removed_at?: string | null
          reason?: string | null
          started_at?: string
          status?: Database["public"]["Enums"]["session_status"]
          subject_id: string
          template_id?: string | null
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          current_position?: number
          deadline?: string | null
          elapsed_ms?: number
          exam_profile_id?: string | null
          filters?: NonNullable<Json>
          finished_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["session_kind"]
          mode?: Database["public"]["Enums"]["session_mode"]
          origin?: string
          paper_id?: string | null
          profile_removed_at?: string | null
          reason?: string | null
          started_at?: string
          status?: Database["public"]["Enums"]["session_status"]
          subject_id?: string
          template_id?: string | null
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_sessions_exam_profile_id_fkey"
            columns: ["exam_profile_id"]
            isOneToOne: false
            referencedRelation: "exam_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_sessions_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_sessions_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_sessions_template_id_user_id_fkey"
            columns: ["template_id", "user_id"]
            isOneToOne: false
            referencedRelation: "practice_templates"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "training_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      training_shares: {
        Row: {
          code: string
          created_at: string
          owner_id: string
          settings: NonNullable<Json>
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          owner_id: string
          settings: NonNullable<Json>
          used_at?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          owner_id?: string
          settings?: NonNullable<Json>
          used_at?: string | null
        }
        Relationships: []
      }
      tutor_agents: {
        Row: {
          color: string | null
          created_at: string
          face: string
          id: string
          name: string
          permissions: string[]
          purpose: string
          tone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          face: string
          id?: string
          name: string
          permissions?: string[]
          purpose?: string
          tone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          color?: string | null
          created_at?: string
          face?: string
          id?: string
          name?: string
          permissions?: string[]
          purpose?: string
          tone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tutor_agents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tutor_memory: {
        Row: {
          created_at: string
          exam_profile_id: string | null
          id: string
          key: string | null
          section: string
          source: string
          text: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exam_profile_id?: string | null
          id?: string
          key?: string | null
          section: string
          source?: string
          text: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          exam_profile_id?: string | null
          id?: string
          key?: string | null
          section?: string
          source?: string
          text?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tutor_memory_exam_profile_id_user_id_fkey"
            columns: ["exam_profile_id", "user_id"]
            isOneToOne: false
            referencedRelation: "exam_profiles"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "tutor_memory_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_plans: {
        Row: {
          created_at: string
          plan: Database["public"]["Enums"]["plan_tier"]
          source: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          plan?: Database["public"]["Enums"]["plan_tier"]
          source?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          plan?: Database["public"]["Enums"]["plan_tier"]
          source?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_plans_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_settings: {
        Row: {
          ai_auto_memory: boolean
          ai_auto_practice: boolean
          ai_history_access: string
          ai_intro_state: string
          ai_permissions: NonNullable<Json>
          ai_proactive: boolean
          ai_tone: string
          ai_use_memory: boolean
          appearance: string
          created_at: string
          daily_goal_minutes: number | null
          difficulty: string
          discovery_source: string | null
          explanation_style: string
          hint_level: number
          learner_status: string | null
          memory_dismissed: string[]
          notifications: NonNullable<Json>
          notifications_seen_at: string | null
          passkey_prompt_state: string
          practice_length: number
          reduce_motion: boolean
          reminders_days: number[]
          reminders_email: boolean
          reminders_push: boolean
          reminders_time: string
          text_size: string
          tour_state: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_auto_memory?: boolean
          ai_auto_practice?: boolean
          ai_history_access?: string
          ai_intro_state?: string
          ai_permissions?: NonNullable<Json>
          ai_proactive?: boolean
          ai_tone?: string
          ai_use_memory?: boolean
          appearance?: string
          created_at?: string
          daily_goal_minutes?: number | null
          difficulty?: string
          discovery_source?: string | null
          explanation_style?: string
          hint_level?: number
          learner_status?: string | null
          memory_dismissed?: string[]
          notifications?: NonNullable<Json>
          notifications_seen_at?: string | null
          passkey_prompt_state?: string
          practice_length?: number
          reduce_motion?: boolean
          reminders_days?: number[]
          reminders_email?: boolean
          reminders_push?: boolean
          reminders_time?: string
          text_size?: string
          tour_state?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          ai_auto_memory?: boolean
          ai_auto_practice?: boolean
          ai_history_access?: string
          ai_intro_state?: string
          ai_permissions?: NonNullable<Json>
          ai_proactive?: boolean
          ai_tone?: string
          ai_use_memory?: boolean
          appearance?: string
          created_at?: string
          daily_goal_minutes?: number | null
          difficulty?: string
          discovery_source?: string | null
          explanation_style?: string
          hint_level?: number
          learner_status?: string | null
          memory_dismissed?: string[]
          notifications?: NonNullable<Json>
          notifications_seen_at?: string | null
          passkey_prompt_state?: string
          practice_length?: number
          reduce_motion?: boolean
          reminders_days?: number[]
          reminders_email?: boolean
          reminders_push?: boolean
          reminders_time?: string
          text_size?: string
          tour_state?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_settings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_topic_mastery: {
        Row: {
          answered: number
          correct: number
          created_at: string
          last_practiced_at: string | null
          recent: boolean[]
          score: number
          topic_id: string
          updated_at: string
          user_id: string
          wrong_streak: number
        }
        ComputedFields: never
        Insert: {
          answered?: number
          correct?: number
          created_at?: string
          last_practiced_at?: string | null
          recent?: boolean[]
          score?: number
          topic_id: string
          updated_at?: string
          user_id: string
          wrong_streak?: number
        }
        Update: {
          answered?: number
          correct?: number
          created_at?: string
          last_practiced_at?: string | null
          recent?: boolean[]
          score?: number
          topic_id?: string
          updated_at?: string
          user_id?: string
          wrong_streak?: number
        }
        Relationships: [
          {
            foreignKeyName: "user_topic_mastery_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_topic_mastery_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_topic_prefs: {
        Row: {
          added: boolean
          exam_profile_id: string
          familiar: boolean
          lesson_done: boolean
          priority: number | null
          removed: boolean
          topic_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added?: boolean
          exam_profile_id: string
          familiar?: boolean
          lesson_done?: boolean
          priority?: number | null
          removed?: boolean
          topic_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          added?: boolean
          exam_profile_id?: string
          familiar?: boolean
          lesson_done?: boolean
          priority?: number | null
          removed?: boolean
          topic_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_topic_prefs_exam_profile_id_user_id_fkey"
            columns: ["exam_profile_id", "user_id"]
            isOneToOne: false
            referencedRelation: "exam_profiles"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "user_topic_prefs_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_topic_prefs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_ai_tokens: {
        Args: { p_day: string; p_tokens: number; p_user: string }
        Returns: number
      }
      add_chat_tokens: {
        Args: {
          p_chat: string
          p_in: number
          p_out: number
          p_summary: number
          p_user: string
        }
        Returns: undefined
      }
      add_memory: {
        Args: {
          p_exam_profile?: string
          p_id?: string
          p_section: string
          p_text: string
        }
        Returns: string
      }
      add_session_task: {
        Args: { p_after_position: number; p_session_id: string }
        Returns: string
      }
      ai_chat_tokens_week: { Args: Record<PropertyKey, never>; Returns: Json }
      ai_settings: { Args: Record<PropertyKey, never>; Returns: Json }
      ai_tokens_now: { Args: { p_user: string }; Returns: Json }
      ai_tokens_total: { Args: { p_day: string }; Returns: number }
      claim_notification: {
        Args: {
          p_body?: string
          p_category: string
          p_href?: string
          p_slot: string
          p_title: string
          p_user: string
        }
        Returns: string
      }
      consume_ai_session: { Args: Record<PropertyKey, never>; Returns: Json }
      create_tutor_agent: {
        Args: {
          p_color?: string
          p_face: string
          p_id?: string
          p_name: string
          p_permissions?: string[]
          p_purpose?: string
          p_tone?: string
        }
        Returns: string
      }
      ensure_profile: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_exam_profile_id: string | null
          avatar_path: string | null
          created_at: string
          first_name: string | null
          id: string
          last_name: string | null
          onboarding_draft: Json | null
          onboarding_state: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      finish_session: {
        Args: { p_how?: string; p_session_id: string }
        Returns: Json
      }
      get_hint: {
        Args: { p_n: number; p_session_task_id: string }
        Returns: string
      }
      get_session_task: {
        Args: { p_position: number; p_session_id: string }
        Returns: Json
      }
      get_session_tasks: { Args: { p_session_id: string }; Returns: Json }
      history_page: {
        Args: { p_before?: string; p_limit?: number; p_sessions?: string[] }
        Returns: Json
      }
      list_papers: {
        Args: { p_exam?: string; p_subject?: string }
        Returns: Json
      }
      my_activity: {
        Args: {
          p_exam_profile: string
          p_kinds?: string[]
          p_limit?: number
          p_offset?: number
          p_search?: string
        }
        Returns: Json
      }
      my_ai_usage: { Args: Record<PropertyKey, never>; Returns: Json }
      my_answers: { Args: Record<PropertyKey, never>; Returns: Json }
      my_diagnostics: {
        Args: Record<PropertyKey, never>
        Returns: {
          exam_profile_id: string
          subject: string
        }[]
      }
      my_history: {
        Args: { p_before?: string; p_limit?: number }
        Returns: Json
      }
      notify_last_emails: {
        Args: { p_users: string[] }
        Returns: {
          last_email: string
          user_id: string
        }[]
      }
      notify_studied: {
        Args: { p_since: string; p_users: string[] }
        Returns: string[]
      }
      notify_week_topics: {
        Args: { p_since: string; p_until: string; p_users: string[] }
        Returns: {
          topics: number
          user_id: string
          weakest_topic: string
        }[]
      }
      notify_weeks: {
        Args: { p_since: string; p_until: string; p_users: string[] }
        Returns: {
          answered: number
          correct: number
          user_id: string
        }[]
      }
      open_training_share: { Args: { p_code: string }; Returns: Json }
      practice_usage: { Args: Record<PropertyKey, never>; Returns: Json }
      put_memory: {
        Args: {
          p_exam_profile?: string
          p_id: string
          p_key?: string
          p_section: string
          p_source: string
          p_text: string
        }
        Returns: string
      }
      review_mistakes: { Args: { p_subject?: string }; Returns: Json }
      running_sitting: { Args: Record<PropertyKey, never>; Returns: Json }
      save_training_share: {
        Args: { p_code?: string; p_settings: Json; p_user: string }
        Returns: string
      }
      search_tasks: {
        Args: {
          p_exam?: string
          p_limit?: number
          p_q: string
          p_subject?: string
        }
        Returns: Json
      }
      self_mark: {
        Args: { p_attempt: string; p_points: number }
        Returns: Json
      }
      session_solutions: { Args: { p_session: string }; Returns: Json }
      set_topic_prefs: {
        Args: {
          p_change: string
          p_exam_profile: string
          p_topic_keys: string[]
        }
        Returns: undefined
      }
      settle_ai_action: {
        Args: {
          p_chat: string
          p_item: string
          p_message: string
          p_state: string
          p_user: string
        }
        Returns: Json
      }
      simulation_usage: { Args: Record<PropertyKey, never>; Returns: Json }
      start_session: {
        Args: {
          p_exam_profile_id?: string
          p_filters?: Json
          p_kind: Database["public"]["Enums"]["session_kind"]
          p_mode: Database["public"]["Enums"]["session_mode"]
          p_paper_id?: string
          p_subject: string
          p_task_ids?: string[]
        }
        Returns: string
      }
      submit_attempt: {
        Args: {
          p_answer: Json
          p_answer_raw?: string
          p_session_task_id: string
          p_time_ms?: number
        }
        Returns: Json
      }
      topic_task_counts: {
        Args: { p_difficulty?: string; p_exam: string; p_subject: string }
        Returns: {
          published: number
          topic_key: string
        }[]
      }
      topic_task_kinds: {
        Args: {
          p_difficulty?: string
          p_exams: string[]
          p_new_only?: boolean
          p_papers?: string[]
          p_subject: string
          p_topic_keys?: string[]
          p_years?: number[]
        }
        Returns: Json
      }
      topic_task_total: {
        Args: {
          p_difficulty?: string
          p_exams: string[]
          p_new_only?: boolean
          p_papers?: string[]
          p_subject: string
          p_topic_keys?: string[]
          p_types?: string[]
          p_years?: number[]
        }
        Returns: number
      }
      undo_ai_turn: {
        Args: { p_chat: string; p_message?: string; p_stopped?: boolean }
        Returns: boolean
      }
      use_training_share: {
        Args: { p_code: string; p_user: string }
        Returns: boolean
      }
    }
    Enums: {
      attempt_status: "graded" | "pending" | "superseded" | "awaiting_marking"
      paper_session: "main" | "additional" | "resit"
      plan_tier: "free" | "pro" | "max"
      session_kind: "practice" | "diagnostic" | "roadmap" | "simulation"
      session_mode: "learning" | "test" | "review" | "exam"
      session_status: "in_progress" | "completed" | "ended"
      task_status: "draft" | "needs_changes" | "reviewed" | "published"
      task_type:
        | "closed_single"
        | "closed_multi"
        | "true_false"
        | "match"
        | "numeric"
        | "open_short"
        | "open_long"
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
      attempt_status: ["graded", "pending", "superseded", "awaiting_marking"],
      paper_session: ["main", "additional", "resit"],
      plan_tier: ["free", "pro", "max"],
      session_kind: ["practice", "diagnostic", "roadmap", "simulation"],
      session_mode: ["learning", "test", "review", "exam"],
      session_status: ["in_progress", "completed", "ended"],
      task_status: ["draft", "needs_changes", "reviewed", "published"],
      task_type: [
        "closed_single",
        "closed_multi",
        "true_false",
        "match",
        "numeric",
        "open_short",
        "open_long",
      ],
    },
  },
} as const
