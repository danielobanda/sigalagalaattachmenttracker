"use client";

type ReportLog = { id: string; date: string; task: string; status: string; comment?: string; skill?: string };
type ReportCheck = { id: string; date: string };
type Props = { profile: any; logs: ReportLog[]; checks: ReportCheck[] };

function dateAt(start: string, offset: number) {
  const [year, month, day] = start.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + offset);
  return date;
}
function isoDate(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}
function displayDate(date: Date) {
  return date.toLocaleDateString("en-KE", { day: "numeric", month: "short" });
}
function displayMonth(date: Date) {
  return date.toLocaleDateString("en-KE", { month: "long", year: "numeric" });
}
function uniqueSkills(entries: ReportLog[]) {
  const seen = new Set<string>();
  return entries.flatMap((entry) => String(entry.skill || "").split(/[,;|]/))
    .map((skill) => skill.trim())
    .filter((skill) => {
      const key = skill.toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.localeCompare(b));
}
function summarizeActivities(entries: ReportLog[]) {
  const activities = entries.map((entry) => String(entry.task || "").replace(/\\s+/g, " ").trim()).filter(Boolean);
  if (!activities.length) return ["No logbook activities were recorded in this period."];
  const groups = Math.min(4, activities.length);
  return Array.from({ length: groups }, (_, index) => {
    const start = Math.floor(index * activities.length / groups);
    const end = Math.floor((index + 1) * activities.length / groups);
    const text = activities.slice(start, end).join("; ");
    return text.length > 460 ? text.slice(0, 457).trimEnd() + "…" : text;
  });
}

export function StudentAttachmentReport({ profile, logs, checks }: Props) {
  const start = String(profile.placementStart || "");
  const validStart = /^\\d{4}-\\d{2}-\\d{2}$/.test(start);
  const periodStart = validStart ? dateAt(start, 0) : null;
  const periodEnd = validStart ? dateAt(start, 90) : null;
  const periodLogs = validStart ? logs.filter((log) => log.date >= start && log.date < isoDate(periodEnd!)) : [];
  const periodChecks = validStart ? checks.filter((check) => check.date >= start && check.date < isoDate(periodEnd!)) : [];
  const presentDates = Array.from(new Set(periodChecks.map((check) => check.date)));
  const approvedLogs = periodLogs.filter((log) => log.status === "Approved");
  const skills = uniqueSkills(approvedLogs);
  const attendance = Math.min(100, Math.round((presentDates.length / 90) * 100));
  const months = validStart ? [0, 30, 60].map((offset, index) => {
    const from = dateAt(start, offset);
    const to = dateAt(start, offset + 30);
    const fromIso = isoDate(from);
    const toIso = isoDate(to);
    const monthLogs = periodLogs.filter((log) => log.date >= fromIso && log.date < toIso);
    const monthChecks = Array.from(new Set(periodChecks.filter((check) => check.date >= fromIso && check.date < toIso).map((check) => check.date)));
    const monthSkills = uniqueSkills(monthLogs.filter((log) => log.status === "Approved"));
    const endInclusive = dateAt(start, offset + 29);
    return {
      title: `Month ${index + 1}: ${displayMonth(from)}${displayMonth(from) !== displayMonth(endInclusive) ? ` – ${displayMonth(endInclusive)}` : ""}`,
      range: `${displayDate(from)} – ${displayDate(endInclusive)}`,
      activities: summarizeActivities(monthLogs),
      skills: monthSkills,
      daysPresent: monthChecks.length,
    };
  }) : [];
  const latestComment = [...approvedLogs].sort((a, b) => b.date.localeCompare(a.date)).find((log) => log.comment?.trim())?.comment?.trim();

  return (
    <section className="reportSheet panel">
      <div className="reportDetails reportStudentDetails">
        <div><small>Student Name</small><b>{profile.name || "—"}</b></div>
        <div><small>Admission Number</small><b>{profile.adm || "—"}</b></div>
        <div><small>Course</small><b>{profile.course || "—"}</b></div>
        <div><small>Attachment Company</small><b>{profile.company || "—"}</b></div>
        <div><small>Workplace Supervisor</small><b>{profile.supervisor || "—"}</b></div>
        <div><small>Attachment Period</small><b>3 Months</b></div>
      </div>

      <section className="reportSection">
        <h3>1. OVERALL SUMMARY</h3>
        <div className="overallSummaryBox">
          <div><small>Total days checked in</small><b>{presentDates.length}</b></div>
          <div><small>Total logbooks approved</small><b>{approvedLogs.length}</b></div>
          <div><small>Total skills learned</small><b>{skills.length}</b></div>
          <div><small>Overall attendance</small><b>{attendance}%</b></div>
        </div>
      </section>

      <section className="reportSection">
        <h3>2. 3 MONTHS SUMMARY</h3>
        <div className="monthSummaryGrid">
          {months.map((month, index) => (
            <article className="monthSummaryCard" key={index}>
              <div className="monthSummaryHeader"><h4>{month.title}</h4><small>{month.range}</small></div>
              <div className="monthSummaryContent">
                <b>What was done</b>
                <ul>{month.activities.map((activity, i) => <li key={i}>{activity}</li>)}</ul>
                <b>Skills learned</b>
                {month.skills.length ? <p>{month.skills.join(", ")}</p> : <p className="mutedReport">No approved skills recorded.</p>}
                <div className="daysPresent"><span>Days present</span><strong>{month.daysPresent}</strong></div>
              </div>
            </article>
          ))}
        </div>
        {!validStart && <p className="mutedReport">The attachment start date is not available, so the monthly summaries cannot be grouped yet.</p>}
      </section>

      <section className="reportSection">
        <h3>3. SKILLS SUMMARY</h3>
        <div className="skillsSummaryBox">
          {skills.length ? <ul>{skills.map((skill) => <li key={skill}>{skill}</li>)}</ul> : <p className="mutedReport">No approved skills have been recorded yet.</p>}
        </div>
      </section>

      <section className="reportSection">
        <h3>4. SUPERVISOR COMMENT + SIGNATURES</h3>
        <div className="supervisorCommentBox">
          <b>Workplace Supervisor Comment</b>
          <p>{latestComment || " "}</p>
        </div>
        <div className="reportSignatures">
          <div><span>Student Signature</span><i /></div>
          <div><span>Supervisor Signature</span><i /></div>
          <div><span>Date</span><i /></div>
        </div>
      </section>
      <p className="reportDisclaimer">This report summarises the student's attachment records for the first 90 days from the recorded attachment start date.</p>
    </section>
  );
}
