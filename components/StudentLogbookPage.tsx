"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { createClient } from "@/lib/supabase/client";
import { CalendarDays, ChevronLeft, ChevronRight, Upload, Image as ImageIcon, QrCode, Download, CheckCircle2, Clock3, X, Loader2, MapPin, Check, Navigation } from "lucide-react";

type Entry = { id: string; entry_date: string; tasks: string; skills: string[]; status: string; reviewer_comment?: string | null };
type Photo = { id: string; logbook_entry_id: string; original_name: string; object_path: string };

const todayKey = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}`;
};
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
const dateKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;

export function StudentLogbookPage() {
  const [studentId, setStudentId] = useState("");
  const [studentDetails, setStudentDetails] = useState({name:"", admissionNumber:"", course:"", department:"", company:"", supervisor:"", supervisorPhone:""});
  const [placementId, setPlacementId] = useState<string | null>(null);
  const [placementPeriod, setPlacementPeriod] = useState<{startDate:string;endDate:string}|null>(null);
  const [userId, setUserId] = useState("");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [selectedDate, setSelectedDate] = useState(todayKey());
  const [month, setMonth] = useState(() => new Date());
  const [task, setTask] = useState("");
  const [skill, setSkill] = useState("");
  const [reflection, setReflection] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [submitNotice, setSubmitNotice] = useState("");
  const [qr, setQr] = useState<{ dataUrl: string; expiresAt: string; startDate: string; endDate: string; reused: boolean } | null>(null);
  const [qrBusy, setQrBusy] = useState("");
  const [attendance, setAttendance] = useState<{id:string;checked_in_at:string;latitude:number|null;longitude:number|null}[]>([]);
  const [checkInBusy, setCheckInBusy] = useState(false);
  const [checkedInToday, setCheckedInToday] = useState(false);

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) { setNotice("Please sign in again."); setLoading(false); return; }
    setUserId(auth.user.id);
    // Resolve the student record server-side. Legacy accounts created before
    // the student/Auth linking trigger may have a valid profile but a null
    // students.profile_id. The server verifies the signed-in identity and
    // safely links only an exact admission-number or email match.
    let student: any = null;
    try {
      const response = await fetch("/api/student/resolve-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok || !result.student) {
        setNotice(result.error || "Your student record could not be matched to this account. Contact the Registrar.");
        setLoading(false);
        return;
      }
      student = result.student;
    } catch {
      setNotice("Unable to verify your student account right now. Please refresh and try again.");
      setLoading(false);
      return;
    }
    setStudentId(student.id);
    const { data: placement } = await supabase.from("placements").select("id,start_date,end_date,status,organizations(name,physical_address)").eq("student_id", student.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    const { data: confirmation } = placement?.id ? await supabase.from("student_placement_confirmations").select("company_contact_name,company_contact_phone").eq("placement_id", placement.id).eq("student_id", student.id).not("institution_verified_at","is",null).order("created_at",{ascending:false}).limit(1).maybeSingle() : {data:null};
    setStudentDetails({name:student.full_name||"",admissionNumber:student.admission_number||"",course:student.course||"",department:student.department||"",company:(placement as any)?.organizations?.name||"",supervisor:confirmation?.company_contact_name||"",supervisorPhone:confirmation?.company_contact_phone||""});
    setPlacementId(placement?.id || null);
    const period = placement?.start_date && placement?.end_date
      ? { startDate: placement.start_date, endDate: placement.end_date }
      : null;
    setPlacementPeriod(period);
    const { data: attendanceRows } = await supabase.from("attendance_checkins").select("id,checked_in_at,latitude,longitude").eq("student_id", student.id).order("checked_in_at", {ascending:false}).limit(30);
    const attendanceList=(attendanceRows||[]) as {id:string;checked_in_at:string;latitude:number|null;longitude:number|null}[];
    setAttendance(attendanceList);
    setCheckedInToday(attendanceList.some(row=>new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Nairobi",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(row.checked_in_at))===todayKey()));
    const { data: rows, error } = await supabase.from("logbook_entries").select("id,entry_date,tasks,skills,status,reviewer_comment").eq("student_id", student.id).order("entry_date", { ascending: false });
    if (error) { setNotice("Your logbook records could not be loaded: " + error.message); setLoading(false); return; }
    const list = (rows || []) as Entry[];
    setEntries(list);

    // Open the calendar on a usable date inside the approved attachment period.
    // This also supports students completing entries after the placement end date.
    if (period) {
      const today = todayKey();
      const lastAllowedDate = period.endDate < today ? period.endDate : today;
      let focusDate = period.startDate;

      if (lastAllowedDate >= period.startDate) {
        focusDate = lastAllowedDate;
        const submitted = new Set(list.map((entry) => entry.entry_date));
        const cursor = new Date(`${lastAllowedDate}T12:00:00`);
        const firstDate = new Date(`${period.startDate}T12:00:00`);

        while (cursor >= firstDate) {
          const candidate = dateKey(cursor);
          if (!submitted.has(candidate)) {
            focusDate = candidate;
            break;
          }
          cursor.setDate(cursor.getDate() - 1);
        }
      }

      setSelectedDate(focusDate);
      setMonth(new Date(`${focusDate}T12:00:00`));
    }

    if (list.length) {
      const { data: docs } = await supabase.from("attachment_documents").select("id,logbook_entry_id,original_name,object_path").eq("student_id", student.id).eq("document_type", "Work evidence photo").in("logbook_entry_id", list.map(x => x.id));
      setPhotos((docs || []) as Photo[]);
    } else setPhotos([]);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const submittedDates = useMemo(() => new Set(entries.map(e => e.entry_date)), [entries]);
  const calendarDays = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return [...Array(offset).fill(null), ...Array.from({ length: count }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))];
  }, [month]);

  function chooseFiles(list: FileList | null) {
    if (!list) return;
    const accepted = Array.from(list);
    const valid = accepted.filter(file => ["image/jpeg", "image/png", "image/webp"].includes(file.type) && file.size <= 10 * 1024 * 1024);
    if (valid.length !== accepted.length) setNotice("Only JPG, PNG or WEBP photos up to 10 MB each are accepted.");
    setFiles(valid.slice(0, 5));
  }

  async function submitEntry() {
    const report = (message: string) => setSubmitNotice(message);

    if (busy) return;
    if (!task.trim()) { report("Describe the work or learning activity for the selected date."); return; }
    if (!studentId || !userId) { report("Your student account is not fully loaded. Refresh the page and sign in again."); return; }
    if (!placementId || !placementPeriod) { report("Your approved attachment dates are not available yet. Contact the Attachment Office."); return; }
    if (selectedDate > todayKey()) { report("You cannot submit a logbook entry for a future date."); return; }
    if (selectedDate < placementPeriod.startDate || selectedDate > placementPeriod.endDate) {
      report("Choose a date within your approved three-month attachment period.");
      return;
    }
    if (entries.some(e => e.entry_date === selectedDate)) {
      report("A logbook entry already exists for this date. Select another date.");
      return;
    }

    setBusy(true);
    setSubmitNotice("");
    try {
      const supabase = createClient();
      const { data: created, error } = await supabase.from("logbook_entries").insert({
        student_id: studentId, placement_id: placementId, entry_date: selectedDate,
        tasks: task.trim(), skills: skill.trim() ? [skill.trim()] : [],
        learning_reflection: reflection.trim() || null, status: "submitted",
      }).select("id,entry_date,tasks,skills,status").single();
      if (error || !created) throw error || new Error("The logbook entry was not created.");

      const uploaded: Photo[] = [];
      for (const file of files) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `${userId}/${studentId}/${created.id}/${crypto.randomUUID()}-${safeName}`;
        const { error: uploadError } = await supabase.storage.from("attachment-documents").upload(path, file, { contentType: file.type, upsert: false });
        if (uploadError) throw new Error("Logbook saved, but photo upload failed: " + uploadError.message);
        const { data: document, error: documentError } = await supabase.from("attachment_documents").insert({
          student_id: studentId, placement_id: placementId, uploaded_by: userId,
          bucket_id: "attachment-documents", object_path: path, original_name: file.name,
          mime_type: file.type, size_bytes: file.size, document_type: "Work evidence photo",
          logbook_entry_id: created.id, status: "submitted",
        }).select("id,logbook_entry_id,original_name,object_path").single();
        if (documentError || !document) throw new Error("Logbook saved, but photo details could not be recorded: " + (documentError?.message || "Unknown error"));
        uploaded.push(document as Photo);
      }

      setEntries(current => [created as Entry, ...current]);
      setPhotos(current => [...uploaded, ...current]);
      setTask(""); setSkill(""); setReflection(""); setFiles([]);
      report("Daily learning entry submitted" + (uploaded.length ? ` with ${uploaded.length} photo(s).` : "."));
    } catch (error: any) {
      report(error?.message || "Unable to submit this logbook entry.");
      try { await load(); } catch { /* Keep the original submission error visible. */ }
    } finally {
      setBusy(false);
    }
  }

  async function checkInAtWorkplace() {
    if(checkInBusy||checkedInToday)return;
    if(!placementId||!placementPeriod){setNotice("Workplace check-in becomes available after your placement is approved by the ILO.");return;}
    if(!navigator.geolocation){setNotice("Location services are not available on this device.");return;}
    setCheckInBusy(true);setNotice("");
    navigator.geolocation.getCurrentPosition(async position=>{
      try{
        const supabase=createClient();
        const {data:created,error}=await supabase.from("attendance_checkins").insert({
          student_id:studentId,placement_id:placementId,latitude:position.coords.latitude,
          longitude:position.coords.longitude,checked_in_at:new Date().toISOString()
        }).select("id,checked_in_at,latitude,longitude").single();
        if(error)throw error;
        setAttendance(current=>[created as any,...current]);
        setCheckedInToday(true);
        setNotice("Your workplace check-in has been recorded successfully.");
      }catch(error:any){setNotice(error?.message||"Unable to record your workplace check-in.");}
      finally{setCheckInBusy(false);}
    },()=>{
      setNotice("Location permission is required. Allow location access in your browser and try again.");
      setCheckInBusy(false);
    },{enableHighAccuracy:true,timeout:15000,maximumAge:0});
  }

  async function createQr() {
    setQrBusy("placement"); setNotice("");
    try {
      const response = await fetch("/api/supervisor-qr/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not access the supervisor QR code.");
      const dataUrl = await QRCode.toDataURL(result.url, { width: 420, margin: 2, errorCorrectionLevel: "H" });
      setQr({ dataUrl, expiresAt: result.expiresAt, startDate: result.startDate, endDate: result.endDate, reused: !!result.reused });
    } catch (error: any) { setNotice(error?.message || "Unable to access QR code."); }
    finally { setQrBusy(""); }
  }

  function downloadSupervisorPass() {
    if (!qr) return;
    const w = window.open("", "_blank");
    if (!w) { setNotice("Allow pop-ups to open the printable supervisor pass."); return; }
    const esc = (v:string) => v.replace(/[&<>\"]/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch] || ch));
    const field = (label:string,value:string) => `<div class="field"><small>${label}</small><b>${esc(value || "Not recorded")}</b></div>`;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Workplace Supervisor Verification Pass</title><style>
      @page{size:A4;margin:18mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#202735;margin:0;background:#fff}.sheet{max-width:760px;margin:0 auto;text-align:center;padding:12px 24px}.crest{width:92px;height:92px;object-fit:contain;margin:4px auto 10px}.school{font-size:22px;font-weight:700;margin:0 0 20px}.rule{height:2px;background:#d6a83c;width:90px;margin:0 auto 22px}.heading{font-size:20px;font-weight:800;margin:0 0 9px}.intro{font-size:13px;color:#586273;margin:0 0 18px}.name{font-size:21px;font-weight:800;margin:0 0 14px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:13px 22px;text-align:left;margin:0 auto 22px;max-width:610px}.field{border-bottom:1px solid #dce1e8;padding:8px 2px}.field small{display:block;color:#687386;font-size:10px;font-weight:700;letter-spacing:.6px;margin-bottom:5px}.field b{font-size:13px}.qr{width:230px;height:230px;object-fit:contain;margin:8px auto 12px}.scan{font-size:14px;font-weight:800;margin:0 0 7px}.note{font-size:11px;color:#5d6675;line-height:1.5;max-width:520px;margin:0 auto}.valid{font-size:12px;font-weight:700;margin:16px 0}.footer{border-top:1px solid #dce1e8;margin:26px auto 0;padding-top:12px;font-size:10px;color:#667085}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}.sheet{padding:0}}
      </style></head><body><main class="sheet"><img class="crest" src="${location.origin}/sigalagala-crest.jpg"><h1 class="school">The Sigalagala National Polytechnic</h1><div class="rule"></div><h2 class="heading">WORKPLACE SUPERVISOR VERIFICATION PASS</h2><p class="intro">This pass identifies the student whose daily workplace activities are submitted for supervisor review.</p><p class="name">${esc(studentDetails.name)}</p><section class="grid">${field("REGISTRATION / ADMISSION NUMBER",studentDetails.admissionNumber)}${field("COURSE",studentDetails.course)}${field("DEPARTMENT",studentDetails.department)}${field("WORKPLACE / COMPANY",studentDetails.company)}${field("WORKPLACE SUPERVISOR",studentDetails.supervisor)}${field("SUPERVISOR CONTACT",studentDetails.supervisorPhone)}${field("ATTACHMENT START DATE",qr.startDate)}${field("ATTACHMENT END DATE",qr.endDate)}</section><img class="qr" src="${qr.dataUrl}" alt="Supervisor verification QR code"><p class="scan">SCAN TO REVIEW AND APPROVE DAILY ACTIVITIES</p><p class="note">The workplace supervisor should scan this QR code to view the student\u2019s submitted daily logbook activities and supporting photo evidence, then approve or reject each entry. The same QR code is used throughout the approved attachment period.</p><p class="valid">Valid for the approved three-month attachment period only.</p><div class="footer">Attachment Management System · Skills to Transform Livelihoods</div></main><script>window.onload=()=>setTimeout(()=>window.print(),500);</script></body></html>`);
    w.document.close();
  }

  const selectedEntry = entries.find(e => e.entry_date === selectedDate);
  const monthLabel = month.toLocaleDateString("en-KE", { month: "long", year: "numeric" });

  if (loading) return <div style={s.loading}>Loading your daily logbook…</div>;

  return <div style={s.page}>
    <div style={s.heading}><div><span style={s.eyebrow}>STUDENT WORK RECORD</span><h1 style={s.title}>Daily Logbook & Check-in</h1><p style={s.sub}>Record what you did at work, attach photo evidence and request supervisor approval.</p></div></div>
    {notice && <div role="status" style={s.notice}>{notice}<button onClick={() => setNotice("")} style={s.dismiss}><X size={15}/></button></div>}
    <nav aria-label="Logbook sections" style={s.quickNav}><a href="#workplace-checkin">Workplace check-in</a><a href="#supervisor-qr">Supervisor QR</a><a href="#learning-calendar">Learning calendar</a><a href="#daily-record">Daily record</a><a href="#submitted-logbooks">Submitted logbooks</a></nav>
    <section id="workplace-checkin" style={s.panel}>
      <div style={s.panelHead}><div><h2 style={s.h2}><MapPin size={19}/> Workplace Check-in</h2><p style={s.muted}>Record your attendance at your attachment workplace using your device location.</p></div><span style={{...s.status,...(checkedInToday?{background:"#dcfce7",color:"#166534"}:{background:"#fff7ed",color:"#9a3412"})}}>{checkedInToday?"Checked in today":"Not checked in"}</span></div>
      <div style={s.checkinBox}>
        <div style={s.checkinIcon}>{checkedInToday?<CheckCircle2 size={25}/>:<Navigation size={25}/>}</div>
        <div style={{flex:1,minWidth:0}}><b style={{display:"block",fontSize:15}}>{checkedInToday?"Attendance recorded for today":"Start your workday"}</b><p style={s.muted}>{checkedInToday?"Your check-in has been saved with the time and location. You can check in once per day.":"When you arrive at your workplace, allow location access and tap the button to record your attendance."}</p></div>
        <button type="button" disabled={checkInBusy||checkedInToday||!placementPeriod} onClick={()=>void checkInAtWorkplace()} style={{...s.submit,opacity:(checkInBusy||checkedInToday||!placementPeriod)?0.65:1}}>{checkInBusy?<><Loader2 size={16}/> Checking in…</>:checkedInToday?"Already checked in":"Check in now"}</button>
      </div>
      {!placementPeriod&&<p style={s.empty}>Check-in will be enabled after your placement is approved and the attachment period is confirmed.</p>}
      <div style={{marginTop:18}}><b style={{fontSize:13}}>Recent attendance</b>{attendance.length?<div style={s.entries}>{attendance.slice(0,7).map(item=><div key={item.id} style={s.attendanceRow}><span><CheckCircle2 size={15}/>{new Date(item.checked_in_at).toLocaleDateString("en-KE",{weekday:"short",day:"numeric",month:"short",year:"numeric"})}</span><small>{new Date(item.checked_in_at).toLocaleTimeString("en-KE",{hour:"2-digit",minute:"2-digit"})}</small><b>Recorded</b></div>)}</div>:<p style={s.empty}>No attendance check-ins recorded yet.</p>}</div>
    </section>
    <section id="supervisor-qr" style={s.panel}>
      <div style={s.panelHead}><div><h2 style={s.h2}><QrCode size={19}/> Workplace Supervisor QR Code</h2><p style={s.muted}>One QR code for your entire three-month attachment. Your supervisor can reuse it to review every submitted logbook.</p></div></div>
      {placementPeriod ? <div style={s.qrPanel}><div style={{display:"grid",gap:10}}><button disabled={!!qrBusy} onClick={()=>void createQr()} style={s.qrButton}>{qrBusy?<Loader2 size={15}/>:<QrCode size={16}/>} {qrBusy?"Loading QR…":qr?"Show my existing supervisor QR":"Get my supervisor QR"}</button><small style={s.muted}>Attachment period: {placementPeriod.startDate} to {placementPeriod.endDate}</small>{qr&&<><img src={qr.dataUrl} alt="Reusable workplace supervisor QR code" width="220" height="220"/><b>{qr.reused?"Existing QR code retrieved":"Supervisor QR code ready"}</b><small style={s.muted}>Valid until {new Date(qr.expiresAt).toLocaleDateString("en-KE")}. Keep this same code for all logbooks.</small><button type="button" onClick={downloadSupervisorPass} style={s.download}><Download size={15}/> Download Supervisor Pass (PDF)</button></>}</div></div> : <p style={s.empty}>Your supervisor QR will be available after the ILO verifies your placement and confirms the attachment dates.</p>}
    </section>
    <section id="learning-calendar" style={s.panel}>
      <div style={s.panelHead}><div><h2 style={s.h2}><CalendarDays size={19}/> Today's Learning Calendar</h2><p style={s.muted}>Select dates within your approved three-month period. A tick marks dates with submitted logbooks.</p></div></div>
      <div style={s.calendarTop}><button style={s.iconButton} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth()-1, 1))}><ChevronLeft size={18}/></button><b>{monthLabel}</b><button style={s.iconButton} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth()+1, 1))}><ChevronRight size={18}/></button></div>
      <div style={s.calendarGrid}>{["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(day=><span key={day} style={s.weekday}>{day}</span>)}{calendarDays.map((date,i)=>date?<button key={dateKey(date)} onClick={()=>setSelectedDate(dateKey(date))} disabled={dateKey(date)>todayKey()||!placementPeriod||dateKey(date)<placementPeriod.startDate||dateKey(date)>placementPeriod.endDate} style={{...s.dateCell,...(dateKey(date)===selectedDate?s.selectedDate:{}),...(submittedDates.has(dateKey(date))?s.hasEntry:{})}}><span>{date.getDate()}</span>{submittedDates.has(dateKey(date))&&<CheckCircle2 size={14}/>}</button>:<span key={"blank-"+i}/>)}</div>
      <div style={s.legend}><span><i style={s.legendTick}>✓</i> Logbook submitted</span><span><i style={s.legendOpen}>○</i> No entry yet</span></div>
    </section>
    <section id="daily-record" style={s.panel}>
      <div style={s.formTitle}><h2 style={s.h2}>Learning record · {new Date(selectedDate+"T12:00:00").toLocaleDateString("en-KE",{weekday:"long",day:"numeric",month:"long",year:"numeric"})}</h2>{selectedEntry&&<span style={s.status}>{selectedEntry.status}</span>}</div>
      {selectedEntry ? <div style={s.existing}><CheckCircle2 size={20}/><div><b>Logbook already submitted for this date</b><p>{selectedEntry.tasks}</p><small>{photos.filter(p=>p.logbook_entry_id===selectedEntry.id).length} photo(s) attached · {selectedEntry.status}</small></div></div>
      : <div style={s.formGrid}>
        <label style={s.label}>What activities did you perform?<textarea value={task} onChange={e=>setTask(e.target.value)} rows={4} maxLength={5000} placeholder="Describe the practical work, tasks completed and what you learned…" style={s.textarea}/></label>
        <label style={s.label}>Skill / area practised <input value={skill} onChange={e=>setSkill(e.target.value)} placeholder="e.g. Network configuration, customer service…" style={s.input}/></label>
        <label style={s.label}>What did you learn? <textarea value={reflection} onChange={e=>setReflection(e.target.value)} rows={3} maxLength={3000} placeholder="Briefly explain the knowledge or skills gained…" style={s.textarea}/></label>
        <div style={s.label}><span>Daily activity photos</span><label style={s.upload}><Upload size={18}/><span>{files.length ? `${files.length} photo(s) selected` : "Choose photos from your phone"}</span><input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e=>chooseFiles(e.target.files)} style={{display:"none"}}/></label><small style={s.muted}>JPG, PNG or WEBP · Maximum 10 MB per photo · Up to 5 photos</small>{files.length>0&&<div style={s.fileList}>{files.map((f,i)=><span key={i}><ImageIcon size={14}/>{f.name}<button type="button" onClick={()=>setFiles(current=>current.filter((_,n)=>n!==i))}><X size={13}/></button></span>)}</div>}</div>
        <button type="button" disabled={busy} onClick={() => void submitEntry()} style={{...s.submit,opacity:busy?.65:1}}>{busy?<><Loader2 size={16}/> Submitting…</>: "Submit Daily Logbook"}</button>
        {submitNotice && <div role="status" aria-live="polite" style={s.notice}>{submitNotice}</div>}
      </div>}
    </section>
    <section id="submitted-logbooks" style={s.panel}>
      <div style={s.panelHead}><div><h2 style={s.h2}>My Submitted Logbooks</h2><p style={s.muted}>The same placement QR code above is used to review all these entries.</p></div></div>
      {entries.length ? <div style={s.entries}>{entries.map(entry=><article key={entry.id} style={s.entry}>
        <div style={s.entryTop}><div><b>{new Date(entry.entry_date+"T12:00:00").toLocaleDateString("en-KE",{day:"numeric",month:"short",year:"numeric"})}</b><p>{entry.tasks}</p><small>{photos.filter(p=>p.logbook_entry_id===entry.id).length} photo(s) · {(entry.skills||[]).join(", ")||"No skill tag"}</small></div><span style={s.status}>{entry.status}</span></div>
      </article>)}</div> : <p style={s.empty}>No logbook entries submitted yet. Select a date on the calendar to begin.</p>}
    </section>

  </div>;
}

const s: Record<string, React.CSSProperties> = {
  page:{maxWidth:1100,margin:"0 auto",display:"grid",gap:18,color:"#172033"},
  loading:{padding:40,textAlign:"center",color:"#475569"},
  heading:{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"},
  eyebrow:{fontSize:11,fontWeight:800,letterSpacing:1.2,color:"#64748b"},
  title:{fontSize:26,margin:"6px 0",fontWeight:800},
  sub:{fontSize:14,color:"#64748b",margin:0},
  panel:{background:"#fff",border:"1px solid #e2e8f0",borderRadius:14,padding:20,boxShadow:"0 3px 12px rgba(15,23,42,.035)",scrollMarginTop:18},
  quickNav:{display:"flex",gap:8,flexWrap:"wrap",position:"sticky",top:8,zIndex:5,padding:"9px 10px",background:"rgba(255,255,255,.96)",border:"1px solid #e2e8f0",borderRadius:12,boxShadow:"0 3px 12px rgba(15,23,42,.05)"},
  panelHead:{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"},
  h2:{display:"flex",alignItems:"center",gap:8,fontSize:17,margin:"0 0 7px",fontWeight:800},
  muted:{fontSize:12,color:"#64748b",margin:0},
  calendarTop:{display:"flex",justifyContent:"space-between",alignItems:"center",maxWidth:420,margin:"18px auto 12px"},
  iconButton:{border:"1px solid #e2e8f0",background:"#fff",borderRadius:8,padding:7,cursor:"pointer",display:"grid",placeItems:"center"},
  calendarGrid:{display:"grid",gridTemplateColumns:"repeat(7,minmax(0,1fr))",gap:6,maxWidth:520,margin:"0 auto"},
  weekday:{textAlign:"center",fontSize:11,color:"#64748b",fontWeight:800,padding:"8px 0"},
  dateCell:{border:"1px solid #e2e8f0",background:"#f8fafc",borderRadius:9,minHeight:48,display:"flex",alignItems:"center",justifyContent:"center",gap:3,flexDirection:"column",cursor:"pointer",fontSize:13,color:"#334155"},
  selectedDate:{outline:"2px solid #1d4f91",outlineOffset:1,background:"#eff6ff"},
  hasEntry:{background:"#ecfdf5",borderColor:"#86efac",color:"#166534",fontWeight:800},
  legend:{display:"flex",gap:20,justifyContent:"center",fontSize:11,color:"#64748b",marginTop:14,flexWrap:"wrap"},
  legendTick:{fontStyle:"normal",color:"#15803d",fontWeight:900,marginRight:5},
  legendOpen:{fontStyle:"normal",color:"#94a3b8",fontWeight:900,marginRight:5},
  formTitle:{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap",marginBottom:16},
  status:{fontSize:11,fontWeight:800,textTransform:"capitalize",borderRadius:99,padding:"5px 9px",background:"#fef3c7",color:"#92400e"},
  formGrid:{display:"grid",gap:14},
  label:{display:"grid",gap:7,fontSize:13,fontWeight:700,color:"#334155"},
  input:{width:"100%",border:"1px solid #cbd5e1",borderRadius:9,padding:"11px 12px",font:"inherit",fontWeight:400},
  textarea:{width:"100%",border:"1px solid #cbd5e1",borderRadius:9,padding:12,font:"inherit",fontWeight:400,resize:"vertical"},
  upload:{display:"flex",alignItems:"center",gap:10,padding:16,border:"1px dashed #94a3b8",borderRadius:10,cursor:"pointer",color:"#1d4f91",background:"#f8fafc"},
  fileList:{display:"flex",gap:8,flexWrap:"wrap"},
  submit:{justifySelf:"start",display:"inline-flex",alignItems:"center",gap:8,border:0,borderRadius:9,padding:"12px 18px",background:"#123b78",color:"#fff",fontWeight:800,cursor:"pointer"},
  notice:{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,padding:"12px 14px",background:"#eff6ff",color:"#1e40af",borderRadius:9,fontSize:13},
  dismiss:{border:0,background:"transparent",color:"inherit",cursor:"pointer"},
  existing:{display:"flex",gap:12,alignItems:"flex-start",padding:16,background:"#f0fdf4",borderRadius:10,color:"#166534"},
  entries:{display:"grid",gap:12,marginTop:16},
  entry:{border:"1px solid #e2e8f0",borderRadius:11,padding:15},
  entryTop:{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:12},
  qrButton:{display:"inline-flex",alignItems:"center",gap:8,marginTop:12,border:"1px solid #1d4f91",background:"#eff6ff",color:"#1d4f91",borderRadius:8,padding:"9px 12px",fontWeight:800,cursor:"pointer"},
  qrPanel:{display:"flex",alignItems:"center",gap:18,flexWrap:"wrap",marginTop:14,padding:14,background:"#f8fafc",borderRadius:10},
  checkinBox:{display:"flex",alignItems:"center",gap:14,flexWrap:"wrap",marginTop:16,padding:16,background:"#f8fafc",border:"1px solid #e2e8f0",borderRadius:12},
  checkinIcon:{width:48,height:48,display:"grid",placeItems:"center",background:"#e0ecff",color:"#1d4f91",borderRadius:12,flexShrink:0},
  attendanceRow:{display:"flex",alignItems:"center",gap:12,padding:"10px 0",borderBottom:"1px solid #eef2f7",fontSize:12},
  download:{display:"inline-flex",alignItems:"center",gap:7,marginTop:10,color:"#1d4f91",fontWeight:800,textDecoration:"none"},
  empty:{fontSize:13,color:"#94a3b8",margin:"18px 0 0"},
};
