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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      weekly_logs: {
        Row: {
          activity: string
          challenges: string | null
          created_at: string
          entry_date: string
          id: string
          learnings: string | null
          placement_id: string
          reviewed_at: string | null
          status: string
          student_confirmed: boolean
          student_id: string
          submitted_at: string | null
          supervisor_comment: string | null
          supervisor_name: string | null
          supervisor_latitude: number | null
          supervisor_longitude: number | null
          supervisor_location_accuracy: number | null
          location_verified_at: string | null
          time_in: string | null
          time_out: string | null
          updated_at: string
          week_number: number
        }
        Insert: {
          activity: string
          challenges?: string | null
          created_at?: string
          entry_date: string
          id?: string
          learnings?: string | null
          placement_id: string
          reviewed_at?: string | null
          status?: string
          student_confirmed?: boolean
          student_id: string
          submitted_at?: string | null
          supervisor_comment?: string | null
          supervisor_name?: string | null
          supervisor_latitude?: number | null
          supervisor_longitude?: number | null
          supervisor_location_accuracy?: number | null
          location_verified_at?: string | null
          time_in?: string | null
          time_out?: string | null
          updated_at?: string
          week_number: number
        }
        Update: {
          activity?: string
          challenges?: string | null
          created_at?: string
          entry_date?: string
          id?: string
          learnings?: string | null
          placement_id?: string
          reviewed_at?: string | null
          status?: string
          student_confirmed?: boolean
          student_id?: string
          submitted_at?: string | null
          supervisor_comment?: string | null
          supervisor_name?: string | null
          supervisor_latitude?: number | null
          supervisor_longitude?: number | null
          location_verified_at?: string | null
          time_in?: string | null
          time_out?: string | null
          updated_at?: string
          week_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "weekly_logs_placement_id_fkey"
            columns: ["placement_id"]
            isOneToOne: false
            referencedRelation: "placements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      assessments: {
        Row: {
          assessed_at: string | null
          assessment_date: string | null
          assessment_type: string
          assessor_id: string | null
          assessor_name: string | null
          assessor_type: string | null
          comments: string | null
          created_at: string
          did_activities_under_supervision: boolean | null
          id: string
          placement_id: string
          score: number | null
          scores_json: Json | null
          signature: string | null
          stamp_url: string | null
          total_score: number | null
        }
        ComputedFields: never
        Insert: {
          assessed_at?: string | null
          assessment_date?: string | null
          assessment_type: string
          assessor_id?: string | null
          assessor_name?: string | null
          assessor_type?: string | null
          comments?: string | null
          created_at?: string
          did_activities_under_supervision?: boolean | null
          id?: string
          placement_id: string
          score?: number | null
          scores_json?: Json | null
          signature?: string | null
          stamp_url?: string | null
          total_score?: number | null
        }
        Update: {
          assessed_at?: string | null
          assessment_date?: string | null
          assessment_type?: string
          assessor_id?: string | null
          assessor_name?: string | null
          assessor_type?: string | null
          comments?: string | null
          created_at?: string
          did_activities_under_supervision?: boolean | null
          id?: string
          placement_id?: string
          score?: number | null
          scores_json?: Json | null
          signature?: string | null
          stamp_url?: string | null
          total_score?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "assessments_assessor_id_fkey"
            columns: ["assessor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_placement_id_fkey"
            columns: ["placement_id"]
            isOneToOne: false
            referencedRelation: "placements"
            referencedColumns: ["id"]
          },
        ]
      }
      attachment_documents: {
        Row: {
          bucket_id: string
          created_at: string
          id: string
          mime_type: string
          object_path: string
          original_name: string
          placement_id: string | null
          size_bytes: number
          status: Database["public"]["Enums"]["record_status"]
          student_id: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          bucket_id?: string
          created_at?: string
          id?: string
          mime_type: string
          object_path: string
          original_name: string
          placement_id?: string | null
          size_bytes: number
          status?: Database["public"]["Enums"]["record_status"]
          student_id: string
          uploaded_by: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          id?: string
          mime_type?: string
          object_path?: string
          original_name?: string
          placement_id?: string | null
          size_bytes?: number
          status?: Database["public"]["Enums"]["record_status"]
          student_id?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "attachment_documents_placement_id_fkey"
            columns: ["placement_id"]
            isOneToOne: false
            referencedRelation: "placements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachment_documents_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachment_documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_checkins: {
        Row: {
          checked_in_at: string
          created_at: string
          id: string
          latitude: number | null
          longitude: number | null
          note: string | null
          placement_id: string | null
          student_id: string
        }
        ComputedFields: never
        Insert: {
          checked_in_at?: string
          created_at?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          note?: string | null
          placement_id?: string | null
          student_id: string
        }
        Update: {
          checked_in_at?: string
          created_at?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          note?: string | null
          placement_id?: string | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_checkins_placement_id_fkey"
            columns: ["placement_id"]
            isOneToOne: false
            referencedRelation: "placements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_checkins_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity_id: string | null
          entity_table: string
          id: number
          metadata: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_table: string
          id?: never
          metadata?: NonNullable<Json>
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_table?: string
          id?: never
          metadata?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          code: string | null
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          code?: string | null
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      logbook_entries: {
        Row: {
          created_at: string
          entry_date: string
          id: string
          learning_reflection: string | null
          placement_id: string | null
          reviewed_at: string | null
          reviewer_comment: string | null
          reviewer_id: string | null
          skills: string[]
          status: Database["public"]["Enums"]["record_status"]
          student_id: string
          tasks: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entry_date?: string
          id?: string
          learning_reflection?: string | null
          placement_id?: string | null
          reviewed_at?: string | null
          reviewer_comment?: string | null
          reviewer_id?: string | null
          skills?: string[]
          status?: Database["public"]["Enums"]["record_status"]
          student_id: string
          tasks: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          entry_date?: string
          id?: string
          learning_reflection?: string | null
          placement_id?: string | null
          reviewed_at?: string | null
          reviewer_comment?: string | null
          reviewer_id?: string | null
          skills?: string[]
          status?: Database["public"]["Enums"]["record_status"]
          student_id?: string
          tasks?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "logbook_entries_placement_id_fkey"
            columns: ["placement_id"]
            isOneToOne: false
            referencedRelation: "placements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "logbook_entries_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "logbook_entries_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          message: string
          read_at: string | null
          recipient_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message: string
          read_at?: string | null
          recipient_id: string
          title: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          read_at?: string | null
          recipient_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          contact_email: string | null
          contact_person: string | null
          contact_phone: string | null
          created_at: string
          id: string
          name: string
          physical_address: string | null
          postal_address: string | null
        }
        ComputedFields: never
        Insert: {
          contact_email?: string | null
          contact_person?: string | null
          contact_phone?: string | null
          created_at?: string
          id?: string
          name: string
          physical_address?: string | null
          postal_address?: string | null
        }
        Update: {
          contact_email?: string | null
          contact_person?: string | null
          contact_phone?: string | null
          created_at?: string
          id?: string
          name?: string
          physical_address?: string | null
          postal_address?: string | null
        }
        Relationships: []
      }
      placements: {
        Row: {
          academic_supervisor_id: string | null
          academic_year: string
          created_at: string
          end_date: string | null
          id: string
          industrial_supervisor_id: string | null
          organization_id: string
          start_date: string | null
          status: string
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_supervisor_id?: string | null
          academic_year: string
          created_at?: string
          end_date?: string | null
          id?: string
          industrial_supervisor_id?: string | null
          organization_id: string
          start_date?: string | null
          status?: string
          student_id: string
          updated_at?: string
        }
        Update: {
          academic_supervisor_id?: string | null
          academic_year?: string
          created_at?: string
          end_date?: string | null
          id?: string
          industrial_supervisor_id?: string | null
          organization_id?: string
          start_date?: string | null
          status?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "placements_academic_supervisor_id_fkey"
            columns: ["academic_supervisor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "placements_industrial_supervisor_id_fkey"
            columns: ["industrial_supervisor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "placements_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "placements_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          contact_email: string | null
          created_at: string
          department_id: string | null
          full_name: string
          id: string
          is_active: boolean
          phone: string | null
          role: Database["public"]["Enums"]["portal_role"]
          updated_at: string
          username: string
        }
        ComputedFields: never
        Insert: {
          contact_email?: string | null
          created_at?: string
          department_id?: string | null
          full_name: string
          id: string
          is_active?: boolean
          phone?: string | null
          role?: Database["public"]["Enums"]["portal_role"]
          updated_at?: string
          username: string
        }
        Update: {
          contact_email?: string | null
          created_at?: string
          department_id?: string | null
          full_name?: string
          id?: string
          is_active?: boolean
          phone?: string | null
          role?: Database["public"]["Enums"]["portal_role"]
          updated_at?: string
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      students: {
        Row: {
          academic_year: string | null
          admission_number: string
          campus: string | null
          course: string | null
          created_at: string
          department_id: string | null
          email: string | null
          full_name: string
          id: string
          id_number: string | null
          phone: string | null
          postal_address: string | null
          profile_id: string | null
          updated_at: string
          year_of_study: string | null
        }
        ComputedFields: never
        Insert: {
          academic_year?: string | null
          admission_number: string
          campus?: string | null
          course?: string | null
          created_at?: string
          department_id?: string | null
          email?: string | null
          full_name: string
          id?: string
          id_number?: string | null
          phone?: string | null
          postal_address?: string | null
          profile_id?: string | null
          updated_at?: string
          year_of_study?: string | null
        }
        Update: {
          academic_year?: string | null
          admission_number?: string
          campus?: string | null
          course?: string | null
          created_at?: string
          department_id?: string | null
          email?: string | null
          full_name?: string
          id?: string
          id_number?: string | null
          phone?: string | null
          postal_address?: string | null
          profile_id?: string | null
          updated_at?: string
          year_of_study?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "students_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "students_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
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
      [_ in never]: never
    }
    Enums: {
      portal_role:
        | "student"
        | "supervisor"
        | "hod"
        | "industrial_supervisor"
        | "admin"
      record_status: "draft" | "submitted" | "approved" | "rejected"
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
      portal_role: [
        "student",
        "supervisor",
        "hod",
        "industrial_supervisor",
        "admin",
        "ilo",
        "dilo",
      ],
      record_status: ["draft", "submitted", "approved", "rejected"],
    },
  },
} as const
