"use client";

import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { createClient } from "@/lib/supabase/client";
import { ClipboardCheck, FileUp, MapPin, Printer, RefreshCw, ShieldCheck, UploadCloud } from "lucide-react";

type Row = Record<string, any>;
const DOCUMENT_TYPES = ["Introduction letter", "Placement letter", "Acceptance letter", "Logbook", "Assessment form", "Other supporting document"];
const COURSE_SKILLS: Record<string, string[]> = {
  ict: ["ICT Support", "Network Configuration", "Web Development", "Database Management", "Hardware Maintenance", "Cybersecurity", "Software Installation", "User Support"],
  electrical: ["Electrical Installation", "Electrical Wiring", "Circuit Testing", "Motor Control", "Electrical Maintenance", "Electrical Safety", "Fault Diagnosis", "Renewable Energy Systems"],
  agriculture: ["Crop Production", "Soil Management", "Pest and Disease Control", "Irrigation Practices", "Livestock Management", "Farm Records", "Agricultural Extension", "Post-harvest Handling"],
  science: ["Laboratory Safety", "Sample Preparation", "Equipment Calibration", "Chemical Handling", "Data Analysis", "Quality Control", "Scientific Reporting", "Laboratory Maintenance"],
  building: ["Site Preparation", "Setting Out", "Concrete and Masonry Work", "Material Testing", "Construction Drawings", "Quantity Estimation", "Site Safety", "Building Inspection"],
  business: ["Office Administration", "Records Management", "Customer Service", "Bookkeeping", "Procurement", "Business Communication", "Digital Office Tools", "Entrepreneurship"],
  health: ["Patient Care", "Infection Prevention", "Vital Signs Monitoring", "Clinical Documentation", "Health Education", "Medical Equipment Handling", "Patient Communication", "Workplace Safety"],
  hospitality: ["Food Preparation", "Food Safety and Hygiene", "Front Office Operations", "Housekeeping", "Customer Service", "Food and Beverage Service", "Event Support", "Hospitality Records"],
  mechanical: ["Machine Operation", "Mechanical Maintenance", "Fabrication", "Welding", "Technical Drawing and CAD", "Fault Diagnosis", "Workshop Safety", "Equipment Servicing"],
  liberal: ["Professional Communication", "Research Skills", "Community Engagement", "Records Management", "Digital Literacy", "Public Relations", "Report Writing", "Teamwork"],
};
const GENERAL_SKILLS = ["Professional Communication", "Teamwork", "Time Management", "Problem Solving", "Digital Literacy", "Workplace Safety"];
function getSkillsForCourse(course: string) {
  const value = course.toLowerCase();
  if (value.includes("ict") || value.includes("information technology")) return COURSE_SKILLS.ict;
  if (value.includes("electrical")) return COURSE_SKILLS.electrical;
  if (value.includes("agriculture")) return COURSE_SKILLS.agriculture;
  if (value.includes("applied science") || value.includes("laboratory")) return COURSE_SKILLS.science;
  if (value.includes("building") || value.includes("civil engineering")) return COURSE_SKILLS.building;
  if (value.includes("business") || value.includes("administration")) return COURSE_SKILLS.business;
  if (value.includes("health")) return COURSE_SKILLS.health;
  if (value.includes("hospitality")) return COURSE_SKILLS.hospitality;
  if (value.includes("mechanical")) return COURSE_SKILLS.mechanical;
  if (value.includes("liberal")) return COURSE_SKILLS.liberal;
  return GENERAL_SKILLS;
}

export function StudentCompliancePage() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [user, setUser] = useState<Row | null>(null);
  const [student, setStudent] = useState<Row | null>(null);
  const [placement, setPlacement] = useState<Row | null>(null);
  const [placementOptions, setPlacementOptions] = useState<Row[]>([]);
  const [documents, setDocuments] = useState<Row[]>([]);
  const [confirmations, setConfirmations] = useState<Row[]>([]);
  const [assessments, setAssessments] = useState<Row[]>([]);
  const [logs, setLogs] = useState<Row[]>([]);
  const [checks, setChecks] = useState<Row[]>([]);
  const [docType, setDocType] = useState(DOCUMENT_TYPES[0]);
  const [file, setFile] = useState<File | null>(null);
  const [workPhoto, setWorkPhoto] = useState<File | null>(null);
  const [pendingWorkPhotoId, setPendingWorkPhotoId] = useState<string | null>(null);
  const [tasks, setTasks] = useState("");
  const [reflection, setReflection] = useState("");
  const [tools, setTools] = useState("");
  const [challenges, setChallenges] = useState("");
  const [hours, setHours] = useState("8");
  const [skill, setSkill] = useState(GENERAL_SKILLS[0]);
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [assessmentScore, setAssessmentScore] = useState("80");
  const [assessmentType, setAssessmentType] = useState("Interim assessment");
  const [assessmentComment, setAssessmentComment] = useState("");
  const [qrCodes, setQrCodes] = useState<Record<string, { url: string; image: string; expiresAt: string }>>({});
  const [qrBusyId, setQrBusyId] = useState("");
  const [verificationNotes, setVerificationNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const db: any = createClient();
      const { data: auth, error: authError } = await db.auth.getUser();
      if (authError || !auth.user) throw new Error("Please sign in to view attachment compliance.");
      const { data: profile, error: profileError } = await db.from("profiles").select("*").eq("id", auth.user.id).single();
      if (profileError || !profile?.is_active) throw new Error("Your active portal profile could not be verified.");
      setUser(profile);
      if (profile.role === "student") {
        const { data: st, error: stError } = await db.from("students").select("*").eq("profile_id", auth.user.id).single();
        if (stError || !st) throw new Error("Your student register record is not linked to this login. Contact the Registrar.");
        setStudent(st);
        setSkill(getSkillsForCourse(st.course || "")[0]);
        const [pl, docs, conf, logsRes, checksRes] = await Promise.all([
          db.from("placements").select("*, organizations(name, physical_address, contact_person, contact_email, contact_phone)").eq("student_id", st.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
          db.from("attachment_documents").select("*").eq("student_id", st.id).order("created_at", { ascending: false }),
          db.from("student_placement_confirmations").select("*").eq("student_id", st.id).order("created_at", { ascending: false }),
          db.from("logbook_entries").select("*").eq("student_id", st.id).order("entry_date", { ascending: false }).limit(100),
          db.from("attendance_checkins").select("*").eq("student_id", st.id).order("checked_in_at", { ascending: false }).limit(500)
        ]);
        if (pl.error) throw pl.error;
        const activePlacement = pl.data || null;
        setPlacement(activePlacement);
        setDocuments(docs.data || []);
        setConfirmations(conf.data || []);
        const latestContact = (conf.data || []).find((item: Row) => item.placement_id === activePlacement?.id);
        if (latestContact && !latestContact.institution_verified_at) {
          setContactName(latestContact.company_contact_name || "");
          setContactEmail(latestContact.company_contact_email || "");
          setContactPhone(latestContact.company_contact_phone || "");
        }
        setLogs(logsRes.data || []);
        setChecks(checksRes.data || []);
        if (activePlacement) {
          const { data: scores } = await db.from("assessments").select("*").eq("placement_id", activePlacement.id).order("created_at", { ascending: false });
          setAssessments(scores || []);
        }
      } else {
        setStudent(null);
        setPlacement(null);
        const { data: plRows, error: placementsError } = await db.from("placements").select("id, student_id, students(full_name, admission_number), organizations(name)").order("created_at", { ascending: false }).limit(100);
        if (placementsError) throw placementsError;
        setPlacementOptions(plRows || []);
        setPlacement(null);
        setAssessments([]);
        const { data: verificationRows } = await db.from("student_placement_confirmations").select("*, students(full_name, admission_number), placements(organizations(name))").order("created_at", { ascending: false }).limit(100);
        setConfirmations(verificationRows || []);
        setDocuments([]);
        setLogs([]);
        setChecks([]);
        // Staff must explicitly select the student placement before recording an assessment.
      }
    } catch (e: any) {
      setNotice(e.message || "Unable to load attachment compliance records.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function uploadDocument() {
    if (!file || !student || !user) { setNotice("Choose a document before uploading."); return; }
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) { setNotice("Documents must be smaller than 10 MB."); return; }
    const allowed = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) { setNotice("Upload a PDF, JPG, PNG or WebP file."); return; }
    setBusy(true); setNotice("");
    try {
      const db: any = createClient();
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = user.id + "/" + student.id + "/" + crypto.randomUUID() + "-" + safeName;
      const { error: uploadError } = await db.storage.from("attachment-documents").upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
      const { error: rowError } = await db.from("attachment_documents").insert({
        student_id: student.id, placement_id: placement?.id || null, uploaded_by: user.id,
        bucket_id: "attachment-documents", object_path: path, original_name: file.name, document_type: docType,
        mime_type: file.type, size_bytes: file.size, status: "submitted"
      });
      if (rowError) {
        await db.storage.from("attachment-documents").remove([path]);
        throw rowError;
      }
      setFile(null); setNotice("Document uploaded securely for attachment review."); await load();
    } catch (e: any) { setNotice("Upload failed: " + (e.message || "Please try again.")); }
    finally { setBusy(false); }
  }

  async function uploadWorkPhoto() {
    if (!workPhoto || !student || !user) { setNotice("Take or choose a photo of the work you completed."); return; }
    const placementVerified = !!placement && confirmations.some(c => c.placement_id === placement.id && !!c.institution_verified_at);
    if (!placementVerified) { setNotice("Work photo evidence can be submitted after the Attachment Office verifies your placement."); return; }
    if (!["image/jpeg", "image/png", "image/webp"].includes(workPhoto.type)) {
      setNotice("Work evidence must be a JPG, PNG or WebP image."); return;
    }
    if (workPhoto.size <= 0 || workPhoto.size > 8 * 1024 * 1024) {
      setNotice("The photo must be smaller than 8 MB. Reduce its size and try again."); return;
    }
    setBusy(true); setNotice("");
    try {
      const db: any = createClient();
      const safeName = workPhoto.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = user.id + "/" + student.id + "/work-evidence-" + crypto.randomUUID() + "-" + safeName;
      const { error: uploadError } = await db.storage.from("attachment-documents").upload(path, workPhoto, { contentType: workPhoto.type, upsert: false });
      if (uploadError) throw uploadError;
      const { data: photoRow, error: rowError } = await db.from("attachment_documents").insert({
        student_id: student.id, placement_id: placement?.id || null, uploaded_by: user.id,
        bucket_id: "attachment-documents", object_path: path, original_name: workPhoto.name,
        document_type: "Work evidence photo", mime_type: workPhoto.type,
        size_bytes: workPhoto.size, status: "submitted"
      }).select("id").single();
      if (rowError || !photoRow) {
        await db.storage.from("attachment-documents").remove([path]);
        throw rowError || new Error("Could not save photo details.");
      }
      setPendingWorkPhotoId(photoRow.id);
      setWorkPhoto(null);
      setNotice("Work evidence photo uploaded securely and attached to your attachment record.");
      await load();
    } catch (e: any) { setNotice("Photo upload failed: " + (e.message || "Please try again.")); }
    finally { setBusy(false); }
  }

  async function submitLogbook() {
    const placementVerified = !!placement && confirmations.some(c => c.placement_id === placement.id && !!c.institution_verified_at);
    if (!placementVerified) { setNotice("Daily logbook submission is available after the Attachment Office verifies your placement."); return; }
    if (!student || !tasks.trim() || !reflection.trim()) { setNotice("Complete the work performed and learning reflection fields."); return; }
    const numericHours = Number(hours);
    if (!Number.isFinite(numericHours) || numericHours <= 0 || numericHours > 24) { setNotice("Enter hours between 0 and 24."); return; }
    setBusy(true);
    try {
      const db: any = createClient();
      const { data: createdEntry, error } = await db.from("logbook_entries").insert({
        student_id: student.id, placement_id: placement?.id || null,
        entry_date: new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" }),
        tasks: tasks.trim(), skills: [skill], learning_reflection: reflection.trim(),
        tools_used: tools.trim() || null, challenges: challenges.trim() || null, hours_worked: numericHours, status: "submitted"
      }).select("id").single();
      if (error || !createdEntry) throw error || new Error("Could not create the logbook entry.");
      if (pendingWorkPhotoId) {
        const { error: linkError } = await db.from("attachment_documents")
          .update({ logbook_entry_id: createdEntry.id }).eq("id", pendingWorkPhotoId);
        if (linkError) throw linkError;
        setPendingWorkPhotoId(null);
      }
      setTasks(""); setReflection(""); setTools(""); setChallenges("");
      setNotice("Structured daily logbook submitted for supervisor review."); await load();
    } catch (e: any) { setNotice("Logbook submission failed: " + e.message); }
    finally { setBusy(false); }
  }

  async function generateSupervisorQr(entryId: string) {
    setQrBusyId(entryId); setNotice("");
    try {
      const response = await fetch("/api/supervisor-qr/create", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not generate the supervisor QR code.");
      const image = await QRCode.toDataURL(result.url, { width: 240, margin: 2, errorCorrectionLevel: "H" });
      setQrCodes(current => ({ ...current, [entryId]: { url: result.url, image, expiresAt: result.expiresAt } }));
      setNotice("Supervisor QR code generated. Show it to your workplace supervisor to scan and review this entry.");
    } catch (e: any) {
      setNotice(e.message || "Unable to generate the supervisor QR code.");
    } finally { setQrBusyId(""); }
  }

  async function confirmPlacement() {
    if (!student || !placement) { setNotice("A placement record must be created by the Registrar first."); return; }
    if (contactName.trim().length < 2 || contactPhone.trim().length < 9) { setNotice("Enter the workplace supervisor full name and a valid mobile number. These details will be checked by the college."); return; }
    setBusy(true);
    try {
      const db: any = createClient();
      const contactPayload = {
        student_id: student.id, placement_id: placement.id,
        company_contact_name: contactName.trim(),
        company_contact_email: contactEmail.trim() || null,
        company_contact_phone: contactPhone.trim()
      };
      const existingUnverified = confirmations.find(c => c.placement_id === placement.id && !c.institution_verified_at);
      const result = existingUnverified
        ? await db.from("student_placement_confirmations").update(contactPayload).eq("id", existingUnverified.id)
        : await db.from("student_placement_confirmations").insert(contactPayload);
      if (result.error) throw result.error;
      setNotice("Your placement confirmation has been submitted to the institution."); await load();
    } catch (e: any) { setNotice("Placement confirmation failed: " + e.message); }
    finally { setBusy(false); }
  }

  async function verifyPlacement(c: Row) {
    if (!user || !["admin", "hod"].includes(user.role)) return;
    if (!c.company_contact_name || !c.company_contact_phone) { setNotice("A supervisor name and mobile number are required before institutional verification."); return; }
    if ((verificationNotes[c.id] || "").trim().length < 10) { setNotice("Record how the college independently confirmed this supervisor contact before verifying the placement."); return; }
    setBusy(true);
    try {
      const db: any = createClient();
      const { error } = await db.from("student_placement_confirmations").update({
        institution_verified_at: new Date().toISOString(), verified_by: user.id,
        verification_comment: verificationNotes[c.id].trim()
      }).eq("id", c.id);
      if (error) throw error;
      setNotice("Placement confirmation marked as verified."); await load();
    } catch (e: any) { setNotice("Placement verification failed: " + e.message); }
    finally { setBusy(false); }
  }

  async function submitAssessment() {
    if (!user || !placement || !["admin", "hod", "supervisor", "industrial_supervisor"].includes(user.role)) return;
    const score = Number(assessmentScore);
    if (!Number.isFinite(score) || score < 0 || score > 100) { setNotice("Assessment score must be between 0 and 100."); return; }
    setBusy(true);
    try {
      const db: any = createClient();
      const { error } = await db.from("assessments").insert({
        placement_id: placement.id, assessor_id: user.id, assessment_type: assessmentType,
        score, comments: assessmentComment.trim() || null, assessed_at: new Date().toISOString()
      });
      if (error) throw error;
      setAssessmentComment(""); setNotice("Supervisor assessment recorded."); await load();
    } catch (e: any) { setNotice("Assessment could not be saved: " + e.message); }
    finally { setBusy(false); }
  }

  async function openDocument(doc: Row) {
    const db: any = createClient();
    const { data, error } = await db.storage.from("attachment-documents").createSignedUrl(doc.object_path, 60);
    if (error || !data?.signedUrl) { setNotice("Could not open this document. Check your access."); return; }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  if (loading) return <div className="loading">Loading attachment compliance records…</div>;
  const isStudent = user?.role === "student";
  const availableSkills = getSkillsForCourse(student?.course || "");
  const activeConfirmation = confirmations.find(c => c.placement_id === placement?.id);
  const confirmed = !!activeConfirmation?.institution_verified_at;
  const attendedDays = new Set(checks.map(c => new Date(c.checked_in_at).toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" }))).size;
  const approvedLogs = logs.filter(l => l.status === "approved").length;
  const placementReady = !!placement && confirmed;
  const documentsReady = documents.length > 0;
  const logbookReady = logs.length > 0;
  return <section className="compliancePage">
    <div className="pageHeading">
      <div><h1>Attachment Compliance</h1><p>Complete each step below to keep your workplace attachment record up to date.</p></div>
      <button className="smallAction" onClick={() => void load()}><RefreshCw size={14}/> Refresh</button>
    </div>
    {notice && <div className="complianceNotice" role="status">{notice}</div>}
    {isStudent && student && <>
      <div className="statGrid">
        <div className="metric"><span>Placement status</span><div><b>{placement?.status || "Not placed"}</b><i><MapPin/></i></div></div>
        <div className="metric"><span>Attendance days</span><div><b>{attendedDays}</b><i><ClipboardCheck/></i></div></div>
        <div className="metric"><span>Documents submitted</span><div><b>{documents.length}</b><i><FileUp/></i></div></div>
        <div className="metric"><span>Approved logbooks</span><div><b>{approvedLogs}</b><i><ShieldCheck/></i></div></div>
      </div>

      <section className="panel">
        <div className="panelTitle"><div><b>Your attachment checklist</b><small>Follow these steps in order. Your progress updates when records are saved and verified.</small></div></div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:10}}>
          <div className="compactRow"><div><b>{placementReady ? "1. Placement verified" : "1. Confirm placement"}</b><small>{placementReady ? "College verification complete" : "Waiting for college verification"}</small></div><span className="pill">{placementReady ? "Complete" : "Pending"}</span></div>
          <div className="compactRow"><div><b>{documentsReady ? "2. Documents uploaded" : "2. Upload documents"}</b><small>{documents.length} supporting document(s)</small></div><span className="pill">{documentsReady ? "Started" : "Pending"}</span></div>
          <div className="compactRow"><div><b>{logbookReady ? "3. Daily logbook started" : "3. Submit daily logbook"}</b><small>{logs.length} entries submitted</small></div><span className="pill">{logbookReady ? "Started" : "Pending"}</span></div>
          <div className="compactRow"><div><b>4. Supervisor review</b><small>{approvedLogs} logbook(s) approved</small></div><span className="pill">{approvedLogs ? "In progress" : "Pending"}</span></div>
        </div>
      </section>

      <section className="panel">
        <div className="panelTitle"><div><b>Step 1 · Workplace and supervisor confirmation</b><small>Check the workplace details, then submit your supervisor's contact for the college to verify.</small></div><span className="pill">{confirmed ? "Verified" : "Awaiting verification"}</span></div>
        {placement ? <>
          <div className="complianceDetails">
            <div><small>WORKPLACE</small><b>{placement.organizations?.name || "Not recorded"}</b></div>
            <div><small>LOCATION</small><b>{placement.organizations?.physical_address || "Not recorded"}</b></div>
            <div><small>ATTACHMENT PERIOD</small><b>{placement.start_date || "Start pending"} – {placement.end_date || "End pending"}</b></div>
            <div><small>PLACEMENT STATUS</small><b>{placement.status || "Pending"}</b></div>
            <div><small>REGISTERED SUPERVISOR</small><b>{activeConfirmation?.company_contact_name || "Not submitted"}</b></div>
            <div><small>SUPERVISOR PHONE</small><b>{activeConfirmation?.company_contact_phone || "Not submitted"}</b></div>
          </div>
          {!confirmed ? <>
            <h3 className="complianceSubhead">Supervisor contact details</h3>
            <p className="complianceHint">Enter the person responsible for supervising you at work. The Attachment Office will independently contact the employer before approving your placement.</p>
            <div className="complianceForm">
              <label>Workplace supervisor full name<input required value={contactName} onChange={e => setContactName(e.target.value)} placeholder="Full name of your supervisor"/></label>
              <label>Supervisor work email (if available)<input type="email" value={contactEmail} onChange={e => setContactEmail(e.target.value)} placeholder="name@company.co.ke"/></label>
              <label>Supervisor mobile number<input required type="tel" value={contactPhone} onChange={e => setContactPhone(e.target.value)} placeholder="+254…"/></label>
            </div>
            <button className="primary" disabled={busy || contactName.trim().length < 2 || contactPhone.trim().length < 9} onClick={() => void confirmPlacement()}>Submit supervisor details for college verification</button>
          </> : <p className="complianceNotice">Your workplace and supervisor details have been verified by the institution.</p>}
        </> : <p className="empty">No workplace placement is linked to your student record yet. Submit your placement through Attachment Placement or contact the Attachment Office.</p>}
      </section>

      <div className="twoCol">
        <details className="panel">
          <summary className="panelTitle"><div><b>Step 2 · Supporting documents</b><small>Upload your introduction letter, placement letter and other required documents.</small></div></summary>
          <label className="complianceField">Document type<select value={docType} onChange={e => setDocType(e.target.value)}>{DOCUMENT_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
          <label className="complianceField">Choose file<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] || null)}/></label>
          {file && <p className="complianceHint">{file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB</p>}
          <p className="complianceHint">PDF or image · maximum 10 MB per file · stored privately</p>
          <button className="primary" disabled={busy || !file} onClick={() => void uploadDocument()}><UploadCloud size={15}/> Upload document</button>
          <div className="complianceList">{documents.filter(d => d.document_type !== "Work evidence photo").map(d => <div className="compactRow" key={d.id}><div><b>{d.original_name}</b><small>{d.document_type || "Supporting document"} · {new Date(d.created_at).toLocaleDateString("en-KE")}</small></div><button className="smallAction" onClick={() => void openDocument(d)}>View</button></div>)}{!documents.some(d => d.document_type !== "Work evidence photo") && <p className="empty">No supporting documents uploaded yet.</p>}</div>
        </details>
        <details className="panel">
          <summary className="panelTitle"><div><b>Step 3 · Photo evidence of your work</b><small>Attach real photos of tasks you completed during attachment.</small></div></summary>
          <p className="complianceHint">Use your phone camera to take a fresh photo, or choose an existing work photo. JPG, PNG or WebP · maximum 8 MB.</p>
          <label className="complianceField">Take / choose work photo<input type="file" accept="image/*" capture="environment" onChange={e => setWorkPhoto(e.target.files?.[0] || null)}/></label>
          {workPhoto && <p className="complianceHint">{workPhoto.name} · {(workPhoto.size / 1024 / 1024).toFixed(2)} MB</p>}
          {pendingWorkPhotoId && <p className="complianceNotice">Photo uploaded. Submit your daily logbook below to link it to the exact work entry.</p>}
          <button className="primary" disabled={busy || !workPhoto || !placementReady} onClick={() => void uploadWorkPhoto()}><UploadCloud size={15}/> Upload work photo</button>
          {!placementReady && <p className="complianceHint">Work photos can be submitted after your workplace is verified by the college.</p>}
          <h3 className="complianceSubhead">Submitted work photos</h3>
          <div className="complianceList">{documents.filter(d => d.document_type === "Work evidence photo").map(d => <div className="compactRow" key={d.id}><div><b>{d.original_name}</b><small>{new Date(d.created_at).toLocaleDateString("en-KE")} · awaiting review</small></div><button className="smallAction" onClick={() => void openDocument(d)}>View photo</button></div>)}{!documents.some(d => d.document_type === "Work evidence photo") && <p className="empty">No work evidence photos uploaded yet.</p>}</div>
        </details>
      </div>

      <section className="panel">
        <div className="panelTitle"><div><b>Step 4 · Daily learning logbook</b><small>Submit one honest entry for each working day. Record tasks, skills learned and time spent.</small></div></div>
        <label className="complianceField">Work performed<textarea value={tasks} onChange={e => setTasks(e.target.value)} rows={3} placeholder="Describe the tasks completed today…"/></label>
        <label className="complianceField">Learning reflection<textarea value={reflection} onChange={e => setReflection(e.target.value)} rows={3} placeholder="What knowledge or skill did you gain?"/></label>
        <div className="complianceForm">
          <label>Tools / resources used<input value={tools} onChange={e => setTools(e.target.value)} placeholder="Software, tools, equipment…"/></label>
          <label>Challenges encountered<input value={challenges} onChange={e => setChallenges(e.target.value)} placeholder="Optional — describe any challenge"/></label>
          <label>Skill area<select value={skill} onChange={e => setSkill(e.target.value)}>{availableSkills.map(s => <option key={s}>{s}</option>)}</select></label>
          <label>Hours worked<input type="number" min="0.5" max="24" step="0.5" value={hours} onChange={e => setHours(e.target.value)}/></label>
        </div>
        <button className="primary" disabled={busy || !tasks.trim() || !reflection.trim() || !placementReady} onClick={() => void submitLogbook()}>Submit daily logbook</button>
        {!placementReady && <p className="complianceHint">Logbook submission becomes available after your placement is verified by the college.</p>}
      </section>

      <section className="panel">
        <div className="panelTitle"><div><b>Step 5 · Attendance, logbook and assessment record</b><small>Your totals are calculated from records saved in the portal. Use this report when following up with the Attachment Office.</small></div><button className="primary" onClick={() => window.print()}><Printer size={14}/> Print report</button></div>
        <div className="complianceDetails">
          <div><small>CHECK-INS</small><b>{checks.length}</b></div>
          <div><small>UNIQUE ATTENDANCE DAYS</small><b>{attendedDays}</b></div>
          <div><small>LOGBOOKS SUBMITTED</small><b>{logs.length}</b></div>
          <div><small>APPROVED LOGBOOKS</small><b>{approvedLogs}</b></div>
          <div><small>SUPERVISOR ASSESSMENTS</small><b>{assessments.length}</b></div>
        </div>
        <h3 className="complianceSubhead">Daily logbook history</h3>
        <div className="tableScroll"><table><thead><tr><th>Date</th><th>Tasks</th><th>Skills</th><th>Hours</th><th>Learning reflection</th><th>Status</th><th>Reviewer comment</th><th>Supervisor QR</th></tr></thead><tbody>{logs.map(l => <tr key={l.id}><td>{l.entry_date}</td><td>{l.tasks}</td><td>{(l.skills || []).join(", ")}</td><td>{l.hours_worked ?? "—"}</td><td>{l.learning_reflection || "—"}</td><td>{l.status}</td><td>{l.reviewer_comment || "—"}</td><td><div className="studentQrCell">{qrCodes[l.id] ? <><img src={qrCodes[l.id].image} alt="Supervisor verification QR code"/><small>Expires {new Date(qrCodes[l.id].expiresAt).toLocaleString("en-KE")}</small><button className="smallAction" onClick={() => void navigator.clipboard.writeText(qrCodes[l.id].url)}>Copy link</button></> : <button className="smallAction" disabled={busy || qrBusyId===l.id || !["submitted","pending"].includes(String(l.status).toLowerCase())} onClick={() => void generateSupervisorQr(l.id)}>{qrBusyId===l.id ? "Generating…" : "Generate QR"}</button>}</div></td></tr>)}</tbody></table>{!logs.length && <p className="empty">No logbook entries have been submitted.</p>}</div>
        <h3 className="complianceSubhead">Supervisor assessments</h3>
        <div className="tableScroll"><table><thead><tr><th>Assessment</th><th>Score</th><th>Comments</th><th>Date</th></tr></thead><tbody>{assessments.map(a => <tr key={a.id}><td>{a.assessment_type}</td><td>{a.score ?? "Pending"}</td><td>{a.comments || "—"}</td><td>{a.assessed_at ? new Date(a.assessed_at).toLocaleDateString("en-KE") : "—"}</td></tr>)}</tbody></table>{!assessments.length && <p className="empty">No supervisor assessments are available yet.</p>}</div>
      </section>
    </>}
    {!isStudent && <>
      <section className="panel">
        <div className="panelTitle"><div><b>Supervisor assessment entry</b><small>Record a formal assessment for a placement assigned to your account.</small></div></div>
        <label className="complianceField">Select student placement<select value={placement?.id || ""} onChange={async e => {
          const selected = placementOptions.find(p => p.id === e.target.value) || null;
          setPlacement(selected); setAssessments([]);
          if (selected) {
            const db: any = createClient();
            const { data, error } = await db.from("assessments").select("*").eq("placement_id", selected.id).order("created_at", { ascending: false });
            if (error) setNotice("Could not load assessments for this placement: " + error.message);
            else setAssessments(data || []);
          }
        }}><option value="">Choose a student and workplace…</option>{placementOptions.map(p => <option key={p.id} value={p.id}>{p.students?.full_name || "Student"} · {p.students?.admission_number || "No admission number"} · {p.organizations?.name || "No workplace"}</option>)}</select></label>
        {placement ? <>
          <div className="complianceDetails"><div><small>STUDENT</small><b>{placement.students?.full_name || "Assigned student"}</b></div><div><small>WORKPLACE</small><b>{placement.organizations?.name || "—"}</b></div></div>
          <div className="complianceForm"><label>Assessment type<select value={assessmentType} onChange={e => setAssessmentType(e.target.value)}><option>Interim assessment</option><option>Final assessment</option><option>Workplace performance</option><option>Professional conduct</option></select></label><label>Score (0–100)<input type="number" min="0" max="100" value={assessmentScore} onChange={e => setAssessmentScore(e.target.value)}/></label></div>
          <label className="complianceField">Assessment comments<textarea rows={3} value={assessmentComment} onChange={e => setAssessmentComment(e.target.value)} placeholder="Provide evidence-based feedback…"/></label>
          <button className="primary" disabled={busy} onClick={() => void submitAssessment()}>Save supervisor assessment</button>
        </> : <p className="empty">Select a student placement to view and assess its records.</p>}
        <h3 className="complianceSubhead">Recent assessments</h3>{assessments.map(a => <div className="compactRow" key={a.id}><div><b>{a.assessment_type} · {a.score ?? "Pending"}</b><small>{a.comments || "No comment"}</small></div></div>)}
      </section>
      <section className="panel">
        <div className="panelTitle"><div><b>Placement confirmations awaiting review</b><small>Independently contact the employer before verifying the student’s workplace and supervisor details.</small></div></div>
        {confirmations.map(c => <div className="compactRow" key={c.id}><div><b>{c.students?.full_name || "Student"} · {c.students?.admission_number || ""}</b><small>{c.placements?.organizations?.name || "Workplace"} · {c.company_contact_name || "No contact name"} · {c.company_contact_phone || "No supervisor phone"} · {c.company_contact_email || "No email"}</small><small>{c.institution_verified_at ? "Verified " + new Date(c.institution_verified_at).toLocaleDateString("en-KE") : "Awaiting institutional verification"}</small>{c.verification_comment && <small>College note: {c.verification_comment}</small>}</div>{!c.institution_verified_at && <div className="placementVerifyActions"><input aria-label="Institutional verification note" value={verificationNotes[c.id] || ""} onChange={e => setVerificationNotes({...verificationNotes,[c.id]:e.target.value})} placeholder="How did the college independently confirm this supervisor?"/><button className="smallAction success" disabled={busy || !c.company_contact_name || !c.company_contact_phone || (verificationNotes[c.id] || "").trim().length < 10} onClick={() => void verifyPlacement(c)}>Verify placement</button></div>}</div>)}
        {!confirmations.length && <p className="empty">No student placement confirmations have been submitted.</p>}
      </section>
    </>}
  </section>;
}
