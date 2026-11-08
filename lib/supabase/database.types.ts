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
      ai_usage_daily: {
        Row: {
          created_at: string
          day: string
          questions_used: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          day: string
          questions_used?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          day?: string
          questions_used?: number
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
          answer: Json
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
        Insert: {
          answer: Json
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
          answer?: Json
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
      exam_profiles: {
        Row: {
          confidence: number
          created_at: string
          exam_date: string
          exam_kind: string
          id: string
          level: string | null
          pace: number
          subjects: string[]
          updated_at: string
          user_id: string
        }
        Insert: {
          confidence: number
          created_at?: string
          exam_date: string
          exam_kind: string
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
      papers: {
        Row: {
          calculator: boolean
          cke_code: string | null
          created_at: string
          exam_id: string
          formula_sheet: boolean
          held_on: string | null
          id: string
          marking_url: string | null
          minutes: number
          pdf_url: string
          points_total: number
          published_at: string | null
          report_url: string | null
          session: Database["public"]["Enums"]["paper_session"]
          slug: string
          status: Database["public"]["Enums"]["task_status"]
          subject_id: string
          syllabus_version_id: string
          updated_at: string
          year: number
        }
        Insert: {
          calculator: boolean
          cke_code?: string | null
          created_at?: string
          exam_id: string
          formula_sheet: boolean
          held_on?: string | null
          id?: string
          marking_url?: string | null
          minutes: number
          pdf_url: string
          points_total: number
          published_at?: string | null
          report_url?: string | null
          session: Database["public"]["Enums"]["paper_session"]
          slug: string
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
          marking_url?: string | null
          minutes?: number
          pdf_url?: string
          points_total?: number
          published_at?: string | null
          report_url?: string | null
          session?: Database["public"]["Enums"]["paper_session"]
          slug?: string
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
      profiles: {
        Row: {
          active_exam_profile_id: string | null
          created_at: string
          first_name: string | null
          id: string
          onboarding_state: string
          updated_at: string
        }
        Insert: {
          active_exam_profile_id?: string | null
          created_at?: string
          first_name?: string | null
          id: string
          onboarding_state?: string
          updated_at?: string
        }
        Update: {
          active_exam_profile_id?: string | null
          created_at?: string
          first_name?: string | null
          id?: string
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
      session_tasks: {
        Row: {
          created_at: string
          flagged: boolean
          hints_used: number
          id: string
          position: number
          revealed_at: string | null
          session_id: string
          task_id: string
          tries: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          flagged?: boolean
          hints_used?: number
          id?: string
          position: number
          revealed_at?: string | null
          session_id: string
          task_id: string
          tries?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          flagged?: boolean
          hints_used?: number
          id?: string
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
          height: number
          id: string
          position: number
          storage_path: string
          task_id: string
          updated_at: string
          width: number
        }
        Insert: {
          alt: string
          created_at?: string
          height: number
          id?: string
          position: number
          storage_path: string
          task_id: string
          updated_at?: string
          width: number
        }
        Update: {
          alt?: string
          created_at?: string
          height?: number
          id?: string
          position?: number
          storage_path?: string
          task_id?: string
          updated_at?: string
          width?: number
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
          status: Database["public"]["Enums"]["task_status"]
          steps: string[]
          task_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          explanation_md?: string | null
          hints: string[]
          mistakes?: string[]
          status?: Database["public"]["Enums"]["task_status"]
          steps: string[]
          task_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          explanation_md?: string | null
          hints?: string[]
          mistakes?: string[]
          status?: Database["public"]["Enums"]["task_status"]
          steps?: string[]
          task_id?: string
          updated_at?: string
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
          height: number
          id: string
          position: number
          storage_path: string
          updated_at: string
          width: number
        }
        Insert: {
          alt: string
          created_at?: string
          group_id: string
          height: number
          id?: string
          position: number
          storage_path: string
          updated_at?: string
          width: number
        }
        Update: {
          alt?: string
          created_at?: string
          group_id?: string
          height?: number
          id?: string
          position?: number
          storage_path?: string
          updated_at?: string
          width?: number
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
      task_groups: {
        Row: {
          created_at: string
          id: string
          intro_md: string
          label: string
          paper_id: string
          source_regions: Json
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          intro_md: string
          label: string
          paper_id: string
          source_regions: Json
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          intro_md?: string
          label?: string
          paper_id?: string
          source_regions?: Json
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
      task_solutions: {
        Row: {
          answer: Json
          created_at: string
          criteria: Json | null
          official_solution_md: string | null
          task_id: string
          updated_at: string
        }
        Insert: {
          answer: Json
          created_at?: string
          criteria?: Json | null
          official_solution_md?: string | null
          task_id: string
          updated_at?: string
        }
        Update: {
          answer?: Json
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
          choices: Json | null
          content_md: string
          created_at: string
          difficulty: string | null
          facility: number | null
          group_id: string | null
          id: string
          max_points: number
          number: string
          paper_id: string
          published_at: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          source_page: number
          source_regions: Json
          status: Database["public"]["Enums"]["task_status"]
          type: Database["public"]["Enums"]["task_type"]
          updated_at: string
        }
        Insert: {
          answer_spec?: Json | null
          choices?: Json | null
          content_md: string
          created_at?: string
          difficulty?: string | null
          facility?: number | null
          group_id?: string | null
          id?: string
          max_points: number
          number: string
          paper_id: string
          published_at?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_page: number
          source_regions: Json
          status?: Database["public"]["Enums"]["task_status"]
          type: Database["public"]["Enums"]["task_type"]
          updated_at?: string
        }
        Update: {
          answer_spec?: Json | null
          choices?: Json | null
          content_md?: string
          created_at?: string
          difficulty?: string | null
          facility?: number | null
          group_id?: string | null
          id?: string
          max_points?: number
          number?: string
          paper_id?: string
          published_at?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_page?: number
          source_regions?: Json
          status?: Database["public"]["Enums"]["task_status"]
          type?: Database["public"]["Enums"]["task_type"]
          updated_at?: string
        }
        Relationships: [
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
          deadline: string | null
          exam_profile_id: string | null
          filters: Json
          finished_at: string | null
          id: string
          kind: Database["public"]["Enums"]["session_kind"]
          mode: Database["public"]["Enums"]["session_mode"]
          paper_id: string | null
          started_at: string
          status: Database["public"]["Enums"]["session_status"]
          subject_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          deadline?: string | null
          exam_profile_id?: string | null
          filters?: Json
          finished_at?: string | null
          id?: string
          kind: Database["public"]["Enums"]["session_kind"]
          mode: Database["public"]["Enums"]["session_mode"]
          paper_id?: string | null
          started_at?: string
          status?: Database["public"]["Enums"]["session_status"]
          subject_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          deadline?: string | null
          exam_profile_id?: string | null
          filters?: Json
          finished_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["session_kind"]
          mode?: Database["public"]["Enums"]["session_mode"]
          paper_id?: string | null
          started_at?: string
          status?: Database["public"]["Enums"]["session_status"]
          subject_id?: string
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
            foreignKeyName: "training_sessions_user_id_fkey"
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
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_session_task: {
        Args: { p_after_position: number; p_session_id: string }
        Returns: string
      }
      consume_ai_question: { Args: never; Returns: number }
      ensure_profile: {
        Args: never
        Returns: {
          active_exam_profile_id: string | null
          created_at: string
          first_name: string | null
          id: string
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
