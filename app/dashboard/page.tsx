"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Activity, BookOpen, Building2, CalendarDays, Check, MapPin, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { PortalApp } from "@/components/TrackerApp";
import { WeeklyLogDashboardCard } from "@/components/WeeklyLogDashboardCard";
import { PlacementDashboardCard } from "@/components/PlacementDashboardCard";

type StudentLog = {
  id: string;
  entry_date: string;
  tasks: string;
  status: string;
};

type DashboardData = {
  name: string;
  course: string;
  company: string;
  attendanceDates: string[];
  logs: StudentLog[];
  checkedInToday: boolean;
  profileComplete: boolean;
};

function nairobiDate(value = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function greeting() {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Nairobi",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date()),
  );
  return hour < 12 ? "Good Morning" : hour < 17 ? "Good Afternoon" : "Good Evening";
}

function weekDays() {
  const today = new Date();
  const weekday = today.getDay();
  const mondayOffset = weekday === 0 ? -6 : 1 - weekday;
  const monday = new Date(today);
  monday.setDate(today.getDate() + mondayOffset);
  return Array.from({ length: 5 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return {
      label: ["Mon", "Tue", "Wed", "Thu", "Fri"][index],
      date: nairobiDate(date),
      day: new Intl.DateTimeFormat("en-GB", {
        timeZone: "Africa/Nairobi",
        day: "numeric",
      }).format(date),
    };
  });
}

function StudentDashboard() {
  const [data, setData] = useState<DashboardData>({
    name: "Student",
    course: "Course not available",
    company: "Company not available",
    attendanceDates: [],
    logs: [],
    checkedInToday: false,
    profileComplete: false,
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const today = nairobiDate();
  const days = useMemo(() => weekDays(), []);

  useEffect(() => {
    let active = true;

    async function loadStudentDashboard() {
      const supabase = createClient();
      const { data: authResult, error: authError } = await supabase.auth.getUser();
      const authUser = authResult?.user;
      if (authError || !authUser) {
        if (active) setLoading(false);
        return;
      }

      const { data: account } = await supabase
        .from("profiles")
        .select("id, role, full_name")
        .eq("id", authUser.id)
        .maybeSingle();

      // Staff accounts continue to use their existing role-specific portal.
      if (!account || account.role !== "student") {
        if (active) setLoading(false);
        return;
      }

      const { data: student } = await supabase
        .from("students")
        .select("id, full_name, course, admission_number, id_number, phone, campus, year_of_study, postal_address, email, department_id")
        .eq("profile_id", authUser.id)
        .maybeSingle();

      if (!student) {
        if (active) {
          setData((current) => ({
            ...current,
            name: account.full_name || "Student",
            course: "Student record not linked",
            company: "No company assigned",
          }));
          setLoading(false);
        }
        return;
      }

      const [placementResult, attendanceResult, logbookResult] = await Promise.all([
        supabase
          .from("placements")
          .select("id, organizations(name)")
          .eq("student_id", student.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("attendance_checkins")
          .select("checked_in_at")
          .eq("student_id", student.id)
          .order("checked_in_at", { ascending: false }),
        supabase
          .from("logbook_entries")
          .select("id, entry_date, tasks, status")
          .eq("student_id", student.id)
          .order("entry_date", { ascending: false })
          .limit(20),
      ]);

      if (!active) return;

      const attendanceDates = (attendanceResult.data || []).map((item: any) =>
        nairobiDate(new Date(item.checked_in_at)),
      );
      const logs = (logbookResult.data || []) as StudentLog[];
      setData({
        name: student.full_name || account.full_name || "Student",
        course: student.course || "Course not available",
        company: (placementResult.data as any)?.organizations?.name || "No company assigned",
        attendanceDates,
        logs,
        checkedInToday: attendanceDates.includes(today),
        profileComplete: Boolean(student.full_name?.trim() && student.admission_number?.trim() && student.id_number?.trim() && student.phone?.trim() && student.campus?.trim() && student.year_of_study?.trim() && student.postal_address?.trim() && student.email?.trim() && student.course?.trim() && student.department_id),
      });
      setLoading(false);
    }

    loadStudentDashboard();
    return () => {
      active = false;
    };
  }, [today]);

  async function checkIn() {
    if (busy || data.checkedInToday) return;
    if (!navigator.geolocation) {
      setMessage("Location services are not available on this device.");
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const supabase = createClient();
          const { data: authResult } = await supabase.auth.getUser();
          if (!authResult.user) throw new Error("Please sign in again.");
          const { data: student } = await supabase
            .from("students")
            .select("id")
            .eq("profile_id", authResult.user.id)
            .maybeSingle();
          if (!student) throw new Error("Your student record is not linked to this account.");

          const { data: placement } = await supabase
            .from("placements")
            .select("id")
            .eq("student_id", student.id)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          const { error } = await supabase.from("attendance_checkins").insert({
            student_id: student.id,
            placement_id: placement?.id || null,
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            checked_in_at: new Date().toISOString(),
          });
          if (error) throw error;

          setData((current) => ({
            ...current,
            checkedInToday: true,
            attendanceDates: [...current.attendanceDates, today],
          }));
          setMessage("Your workplace check-in has been recorded.");
        } catch (error: any) {
          setMessage(error?.message || "Check-in failed. Please try again.");
        } finally {
          setBusy(false);
        }
      },
      () => {
        setMessage("Allow location access to record your workplace check-in.");
        setBusy(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  if (loading) {
    return <main style={styles.loading}>Loading your student dashboard…</main>;
  }

  // Keep the existing dashboards for staff, HOD, ILO and administrators.
  // Student accounts never render the shared dashboard or institution-wide data.
  if (!data.name && !data.course) return <PortalApp />;

  return (
    <main style={styles.page}>
      <div style={styles.container}>
        <header style={styles.header}>
          <div>
            <p style={styles.eyebrow}>SIGALAGALA NATIONAL POLYTECHNIC</p>
            <h1 style={styles.greeting}>{greeting()}, {data.name}</h1>
            <p style={styles.subheading}>{data.course} <span style={styles.dot}>•</span> <Building2 size={15} /> {data.company}</p>
          </div>
          <div style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}><span style={{fontSize:11,fontWeight:800,padding:"7px 10px",borderRadius:99,background:data.profileComplete?"#dcfce7":"#fef3c7",color:data.profileComplete?"#166534":"#92400e"}}>Profile: {data.profileComplete?"Complete":"Incomplete"}</span><Link href="/profile" style={styles.profileLink}>My Profile</Link></div>
        </header>

        {!data.checkedInToday ? (
          <section style={styles.checkInAlert}>
            <div style={styles.alertIcon}><MapPin size={24} /></div>
            <div style={{ flex: 1 }}>
              <h2 style={styles.alertTitle}>You have not checked in today</h2>
              <p style={styles.alertText}>Record your workplace attendance for today.</p>
            </div>
            <button onClick={checkIn} disabled={busy} style={styles.checkInButton}>
              {busy ? "CHECKING IN…" : "CHECK IN NOW"}
            </button>
          </section>
        ) : (
          <section style={styles.checkedIn}>
            <Check size={22} />
            <div><b>You're checked in for today</b><span>Your attendance has been recorded.</span></div>
          </section>
        )}

        {message && <p role="status" style={styles.message}>{message}</p>}

        <section style={styles.stats}>
          <article style={styles.statCard}>
            <div style={styles.statIcon}><CalendarDays size={20} /></div>
            <span style={styles.statLabel}>My Attendance</span>
            <strong style={styles.statValue}>{data.attendanceDates.length}</strong>
            <small style={styles.statHint}>Recorded check-in days</small>
          </article>
          <article style={styles.statCard}>
            <div style={styles.statIcon}><BookOpen size={20} /></div>
            <span style={styles.statLabel}>Logbook Submitted</span>
            <strong style={styles.statValue}>{data.logs.length}</strong>
            <small style={styles.statHint}>My submitted entries</small>
          </article>
          <article style={styles.statCard}>
            <div style={styles.statIcon}><Activity size={20} /></div>
            <span style={styles.statLabel}>Waiting for Supervisor</span>
            <strong style={styles.statValue}>{data.logs.filter((log) => ["submitted", "pending"].includes(log.status.toLowerCase())).length}</strong>
            <small style={styles.statHint}>Awaiting review</small>
          </article>
        </section>

        <PlacementDashboardCard />

        <WeeklyLogDashboardCard />

        <section style={styles.panel}>
          <div style={styles.sectionHeading}>
            <h2 style={styles.sectionTitle}>This Week</h2>
            <span style={styles.muted}>Monday – Friday</span>
          </div>
          <div style={styles.week}>
            {days.map((day) => {
              const attended = data.attendanceDates.includes(day.date);
              return (
                <div key={day.date} style={styles.weekDay}>
                  <span style={styles.weekLabel}>{day.label}</span>
                  <span style={styles.weekDate}>{day.day}</span>
                  <span aria-label={attended ? "Checked in" : "Not checked in"} style={{ ...styles.dayMark, ...(attended ? styles.dayPresent : styles.dayAbsent) }}>
                    {attended ? <Check size={17} /> : <X size={17} />}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section style={styles.panel}>
          <div style={styles.sectionHeading}>
            <h2 style={styles.sectionTitle}>My Last Logbooks</h2>
            <Link href="/logbook" style={styles.viewLink}>Open logbook</Link>
          </div>
          {data.logs.length ? (
            <div style={styles.logList}>
              {data.logs.slice(0, 5).map((log) => (
                <article key={log.id} style={styles.logItem}>
                  <div style={{ minWidth: 0 }}>
                    <b style={styles.logDate}>{log.entry_date}</b>
                    <p style={styles.logTask}>{log.tasks}</p>
                  </div>
                  <span style={{
                    ...styles.status,
                    ...(log.status.toLowerCase() === "approved" ? styles.approved : ["submitted", "pending"].includes(log.status.toLowerCase()) ? styles.pending : styles.otherStatus),
                  }}>{log.status}</span>
                </article>
              ))}
            </div>
          ) : (
            <p style={styles.empty}>You have not submitted any logbooks yet.</p>
          )}
        </section>
        <footer style={styles.footer}>© 2026 Obanda Global Tech Solutions. All rights reserved.</footer>
      </div>
    </main>
  );
}

export default function Page() {
  const [role, setRole] = useState<"student" | "other" | "loading">("loading");

  useEffect(() => {
    let active = true;
    createClient().auth.getUser().then(async ({ data }) => {
      if (!data.user) {
        if (active) setRole("other");
        return;
      }
      const { data: profile } = await createClient()
        .from("profiles")
        .select("role")
        .eq("id", data.user.id)
        .maybeSingle();
      if (active) setRole(profile?.role === "student" ? "student" : "other");
    });
    return () => { active = false; };
  }, []);

  if (role === "loading") return <main style={styles.loading}>Loading your dashboard…</main>;
  return role === "student" ? <StudentDashboard /> : <PortalApp />;
}

const styles: Record<string, React.CSSProperties> = {
  loading: { minHeight: "100vh", display: "grid", placeItems: "center", color: "#334155", fontFamily: "Arial, sans-serif" },
  page: { minHeight: "100vh", background: "#f4f6fa", padding: "30px 18px", fontFamily: "Arial, sans-serif", color: "#172033" },
  container: { maxWidth: 1080, margin: "0 auto" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, marginBottom: 26, flexWrap: "wrap" },
  eyebrow: { margin: "0 0 8px", color: "#64748b", fontSize: 11, fontWeight: 800, letterSpacing: 1.2 },
  greeting: { margin: 0, fontSize: "clamp(24px, 4vw, 34px)", fontWeight: 800, letterSpacing: -0.7 },
  subheading: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, color: "#64748b", margin: "10px 0 0", fontSize: 14 },
  dot: { color: "#cbd5e1" },
  profileLink: { color: "#123b78", fontWeight: 700, textDecoration: "none", fontSize: 14 },
  checkInAlert: { display: "flex", alignItems: "center", gap: 16, background: "#b91c1c", color: "#fff", padding: "22px 24px", borderRadius: 16, boxShadow: "0 8px 22px rgba(185,28,28,.16)", flexWrap: "wrap" },
  alertIcon: { width: 46, height: 46, display: "grid", placeItems: "center", borderRadius: 12, background: "rgba(255,255,255,.16)" },
  alertTitle: { margin: "0 0 5px", fontSize: 18, fontWeight: 800 },
  alertText: { margin: 0, color: "#fee2e2", fontSize: 13 },
  checkInButton: { border: 0, borderRadius: 9, padding: "13px 18px", background: "#fff", color: "#991b1b", fontWeight: 900, letterSpacing: .3, cursor: "pointer" },
  checkedIn: { display: "flex", alignItems: "center", gap: 13, background: "#ecfdf5", color: "#047857", border: "1px solid #a7f3d0", borderRadius: 14, padding: "18px 22px", marginBottom: 22 },
  stats: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 16, margin: "22px 0" },
  statCard: { background: "#fff", border: "1px solid #e7ebf1", borderRadius: 14, padding: 20, display: "flex", flexDirection: "column", gap: 8, boxShadow: "0 3px 12px rgba(15,23,42,.035)" },
  statIcon: { color: "#1d4f91", marginBottom: 2 },
  statLabel: { color: "#64748b", fontSize: 13, fontWeight: 700 },
  statValue: { fontSize: 32, lineHeight: 1.1, color: "#172033" },
  statHint: { color: "#94a3b8", fontSize: 12 },
  panel: { background: "#fff", border: "1px solid #e7ebf1", borderRadius: 14, padding: 22, marginBottom: 18, boxShadow: "0 3px 12px rgba(15,23,42,.03)" },
  sectionHeading: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 18 },
  sectionTitle: { margin: 0, fontSize: 18, fontWeight: 800 },
  muted: { color: "#94a3b8", fontSize: 12 },
  week: { display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 10 },
  weekDay: { display: "flex", flexDirection: "column", alignItems: "center", gap: 7, background: "#f8fafc", borderRadius: 12, padding: "14px 6px" },
  weekLabel: { color: "#64748b", fontSize: 12, fontWeight: 800 },
  weekDate: { color: "#334155", fontSize: 13 },
  dayMark: { width: 30, height: 30, display: "grid", placeItems: "center", borderRadius: "50%" },
  dayPresent: { background: "#dcfce7", color: "#15803d" },
  dayAbsent: { background: "#fee2e2", color: "#b91c1c" },
  viewLink: { color: "#1d4f91", textDecoration: "none", fontWeight: 700, fontSize: 13 },
  logList: { display: "flex", flexDirection: "column" },
  logItem: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14, padding: "14px 0", borderBottom: "1px solid #eef2f7" },
  logDate: { fontSize: 13, color: "#334155" },
  logTask: { margin: "5px 0 0", color: "#64748b", fontSize: 13, overflowWrap: "anywhere" },
  status: { flexShrink: 0, borderRadius: 99, padding: "5px 9px", fontSize: 11, fontWeight: 800, textTransform: "capitalize" },
  approved: { background: "#dcfce7", color: "#166534" },
  pending: { background: "#fef3c7", color: "#92400e" },
  otherStatus: { background: "#f1f5f9", color: "#475569" },
  empty: { margin: 0, color: "#94a3b8", fontSize: 13, padding: "8px 0" },
  message: { margin: "12px 0", color: "#334155", fontSize: 13 },
  footer: { padding: "12px 0 4px", textAlign: "center", color: "#94a3b8", fontSize: 11 },
};
