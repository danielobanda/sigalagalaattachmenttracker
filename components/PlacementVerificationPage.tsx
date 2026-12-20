"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type DocumentRow = { id:string; original_name:string; mime_type:string; document_type?:string|null; status:string; created_at:string; signedUrl?:string|null };
type PlacementRow = {
  id:string; status:string; start_date:string|null; end_date:string|null; documents:DocumentRow[];
  students?:{full_name?:string;admission_number?:string;course?:string;academic_year?:string}|null;
  organizations?:{name?:string;physical_address?:string}|null;
  contact?:{id:string;company_contact_name:string|null;company_contact_phone:string|null;institution_verified_at:string|null;verification_comment:string|null}|null;
};
type AuditRow = {id:string;placement_id:string;decision:"approve"|"reject";notes:string;verified_by:string;created_at:string};

const surface:React.CSSProperties={background:"var(--card,#fff)",border:"1px solid var(--border,#e2e8f0)",borderRadius:14};
const muted:React.CSSProperties={color:"var(--muted-foreground,#64748b)"};
const smallLabel:React.CSSProperties={fontSize:11,fontWeight:750,letterSpacing:".07em",textTransform:"uppercase",...muted};

export function PlacementVerificationPage() {
  const [rows,setRows]=useState<PlacementRow[]>([]);
  const [auditRows,setAuditRows]=useState<AuditRow[]>([]);
  const [notes,setNotes]=useState<Record<string,string>>({});
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState<string|null>(null);
  const [notice,setNotice]=useState("");
  const [query,setQuery]=useState("");
  const [view,setView]=useState<"review"|"approved"|"returned"|"history">("review");
  const [selectedId,setSelectedId]=useState<string|null>(null);

  const load=useCallback(async()=>{
    setLoading(true); setNotice("");
    try {
      const response=await fetch("/api/admin/placement-verification",{cache:"no-store"});
      const result=await response.json();
      if(!response.ok) throw new Error(result.error||"Placement register could not be loaded.");
      const placements=Array.isArray(result.placements)?result.placements:[];
      setRows(placements); setAuditRows(Array.isArray(result.records)?result.records:[]);
      setSelectedId(current=>current&&placements.some((p:PlacementRow)=>p.id===current)?current:(placements.find((p:PlacementRow)=>p.status==="pending")?.id||placements[0]?.id||null));
    } catch(error:any) { setNotice(error?.message||"Unable to load placement register."); }
    finally { setLoading(false); }
  },[]);
  useEffect(()=>{void load();},[load]);

  const counts=useMemo(()=>({
    review:rows.filter(r=>r.status==="pending").length,
    approved:rows.filter(r=>r.status==="active"||r.status==="completed").length,
    returned:rows.filter(r=>r.status==="rejected").length,
  }),[rows]);
  const visible=useMemo(()=>rows.filter(r=>{
    if(view==="review"&&r.status!=="pending") return false;
    if(view==="approved"&&!["active","completed"].includes(r.status)) return false;
    if(view==="returned"&&r.status!=="rejected") return false;
    return [r.students?.full_name,r.students?.admission_number,r.students?.course,r.organizations?.name].join(" ").toLowerCase().includes(query.toLowerCase());
  }),[rows,view,query]);
  const selected=visible.find(r=>r.id===selectedId)||visible[0]||null;
  const date=(value:string|null)=>value?new Date(value+"T00:00:00").toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"}):"Not recorded";
  const statusLabel=(status:string)=>status==="pending"?"Awaiting review":status==="rejected"?"Returned for correction":status==="completed"?"Completed":"Approved";

  async function decide(row:PlacementRow,decision:"approve"|"reject") {
    const enteredNote=(notes[row.id]||"").trim();
    const note=decision==="approve"?(enteredNote||"Placement approved after ILO document review."):enteredNote;
    if(!row.contact?.id){setNotice("This placement is incomplete: workplace supervisor details are missing.");return;}
    if(decision==="reject"&&note.length<5){setNotice("Add a clear correction note of at least five characters before returning this placement.");return;}
    if(decision==="approve"&&!row.documents?.some(doc=>doc.document_type==="Acceptance Letter")){setNotice("An Acceptance Letter is required before this placement can be approved.");return;}
    setBusy(row.id);setNotice("");
    try {
      const response=await fetch("/api/admin/placement-verification",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({placementId:row.id,confirmationId:row.contact.id,decision,notes:note})});
      const result=await response.json();
      if(!response.ok) throw new Error(result.error||"The review decision could not be saved.");
      setNotice(decision==="approve"?"Placement approved. The student record has been updated.":"Placement returned to the student with your correction note.");
      await load();
    } catch(error:any){setNotice(error?.message||"Unable to save review decision.");}
    finally{setBusy(null);}
  }

  return <main className="iloPlacementWorkspace" style={{display:"grid",gap:18,maxWidth:1440,margin:"0 auto"}}>
    <header style={{...surface,padding:"22px 24px",display:"flex",justifyContent:"space-between",alignItems:"center",gap:16,flexWrap:"wrap",background:"linear-gradient(120deg,rgba(20,83,45,.08),var(--card,#fff) 65%)"}}>
      <div><div style={smallLabel}>ATTACHMENT OFFICE · ILO</div><h1 style={{fontSize:25,margin:"7px 0 5px",letterSpacing:"-.025em"}}>Placement verification</h1><p style={{margin:0,maxWidth:720,...muted}}>Review placement details and supporting evidence, record an institutional decision, and keep a traceable review history.</p></div>
      <button className="primary" onClick={()=>void load()} disabled={loading}>{loading?"Refreshing…":"↻ Refresh register"}</button>
    </header>

    <section style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12}}>
      {[{label:"Awaiting review",value:counts.review,desc:"Requires ILO attention",tone:"#b7791f"},{label:"Approved placements",value:counts.approved,desc:"Verified by the institution",tone:"#16804a"},{label:"Returned for correction",value:counts.returned,desc:"Student action required",tone:"#b45309"},{label:"Total records",value:rows.length,desc:"All submitted placements",tone:"#475569"}].map((item,i)=><div key={item.label} style={{...surface,padding:"16px 18px",display:"flex",gap:13,alignItems:"center"}}><div style={{width:4,height:44,borderRadius:8,background:item.tone}}/><div><div style={{fontSize:12,...muted}}>{item.label}</div><div style={{fontSize:29,fontWeight:800,lineHeight:1.2,margin:"3px 0"}}>{item.value}</div><div style={{fontSize:11,...muted}}>{item.desc}</div></div></div>)}
    </section>

    {notice&&<div role="status" style={{...surface,padding:"12px 16px",borderLeft:"4px solid #16804a"}}>{notice}</div>}

    <section className="iloReviewPanel" style={{...surface,overflow:"hidden"}}>
      <div style={{padding:"17px 20px",borderBottom:"1px solid var(--border,#e2e8f0)",display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
        <div><h2 style={{fontSize:17,margin:0}}>Placement review queue</h2><p style={{fontSize:12,margin:"4px 0 0",...muted}}>Select a student record to inspect documents and make a decision.</p></div>
        <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
          {[{id:"review",label:"To review",count:counts.review},{id:"approved",label:"Approved",count:counts.approved},{id:"returned",label:"Returned",count:counts.returned},{id:"history",label:"History",count:auditRows.length}].map(tab=><button key={tab.id} onClick={()=>setView(tab.id as typeof view)} className={view===tab.id?"primary":""} style={{fontSize:12,padding:"8px 11px"}}>{tab.label} <b>{tab.count}</b></button>)}
        </div>
      </div>
      {view==="history"?<div style={{padding:20}}>{loading?<p>Loading review history…</p>:auditRows.length===0?<p style={muted}>No placement decisions have been recorded yet.</p>:<div style={{display:"grid",gap:0}}>{auditRows.map(a=><div key={a.id} style={{display:"grid",gridTemplateColumns:"minmax(150px,1fr) minmax(120px,1fr) minmax(180px,2fr)",gap:12,padding:"14px 4px",borderBottom:"1px solid var(--border,#e2e8f0)"}}><b>{a.decision==="approve"?"Placement approved":"Returned for correction"}</b><small style={muted}>{new Date(a.created_at).toLocaleString()}</small><span style={{fontSize:13}}>{a.notes||"No review note"}<small style={{display:"block",...muted}}>Reference: {a.placement_id}</small></span></div>)}</div>}</div>:<div className="iloReviewLayout" style={{display:"grid",gridTemplateColumns:"minmax(270px, .85fr) minmax(0,1.7fr)",minHeight:440}}>
        <aside className="iloPlacementList" style={{borderRight:"1px solid var(--border,#e2e8f0)",padding:15,background:"var(--muted,rgba(148,163,184,.05))"}}>
          <input aria-label="Search placements" placeholder="Search student, admission no. or company…" value={query} onChange={e=>setQuery(e.target.value)} style={{width:"100%",marginBottom:12}}/>
          <div style={{display:"grid",gap:8}}>
            {loading?<p style={muted}>Loading placement records…</p>:visible.length===0?<p style={{fontSize:13,...muted}}>No records in this queue.</p>:visible.map(row=><button key={row.id} onClick={()=>setSelectedId(row.id)} style={{textAlign:"left",padding:13,borderRadius:10,border:selected?.id===row.id?"1px solid #16804a":"1px solid var(--border,#e2e8f0)",background:selected?.id===row.id?"rgba(22,128,74,.09)":"var(--card,#fff)",cursor:"pointer",color:"inherit"}}>
              <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center"}}><b style={{fontSize:13}}>{row.students?.full_name||"Student record unavailable"}</b><span style={{fontSize:10,fontWeight:700,color:row.status==="pending"?"#a16207":row.status==="rejected"?"#b45309":"#16804a"}}>{statusLabel(row.status)}</span></div>
              <div style={{fontSize:11,marginTop:5,...muted}}>{row.students?.admission_number||"No admission number"}</div>
              <div style={{fontSize:12,marginTop:7}}>{row.organizations?.name||"Placement organisation not provided"}</div>
              <div style={{fontSize:10,marginTop:5,...muted}}>{date(row.start_date)} – {date(row.end_date)}</div>
            </button>)}
          </div>
        </aside>
        <div className="iloPlacementDetail" style={{padding:20,minWidth:0}}>
          {!selected?<div style={{minHeight:330,display:"grid",placeItems:"center",textAlign:"center"}}><div><div style={{fontSize:30,marginBottom:8}}>✓</div><b>{view==="review"?"All caught up":"No placement selected"}</b><p style={{fontSize:13,...muted}}>There are no records to display in this section.</p></div></div>:<>
            <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",alignItems:"flex-start"}}><div><div style={smallLabel}>{selected.students?.admission_number||"ADMISSION NUMBER NOT RECORDED"}</div><h2 style={{fontSize:22,margin:"5px 0"}}>{selected.students?.full_name||"Student record unavailable"}</h2><div style={{fontSize:13,...muted}}>{selected.students?.course||"Course not recorded"} · {selected.students?.academic_year||"Academic year not recorded"}</div></div><span className="pill">{statusLabel(selected.status)}</span></div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",gap:12,margin:"19px 0",padding:"15px",borderRadius:10,background:"var(--muted,rgba(148,163,184,.1))"}}>
              <div><div style={smallLabel}>Organisation</div><b>{selected.organizations?.name||"Not provided"}</b></div>
              <div><div style={smallLabel}>Workplace location</div><b>{selected.organizations?.physical_address||"Not provided"}</b></div>
              <div><div style={smallLabel}>Workplace supervisor</div><b>{selected.contact?.company_contact_name||"Not provided"}</b><small style={{display:"block",...muted}}>{selected.contact?.company_contact_phone||"Contact not provided"}</small></div>
              <div><div style={smallLabel}>Attachment period</div><b>{date(selected.start_date)} – {date(selected.end_date)}</b></div>
            </div>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap",marginBottom:10}}><div><h3 style={{fontSize:16,margin:0}}>Supporting documents</h3><small style={muted}>Check the acceptance letter and any required official stamps.</small></div><span style={{fontSize:12,...muted}}>{selected.documents?.length||0} uploaded</span></div>
            {!selected.documents?.length?<div style={{padding:15,border:"1px dashed var(--border,#cbd5e1)",borderRadius:10,fontSize:13,color:"#a16207"}}>No supporting documents uploaded. Do not approve until the required evidence is attached.</div>:<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:9}}>{selected.documents.map(doc=><div key={doc.id} style={{padding:12,border:"1px solid var(--border,#e2e8f0)",borderRadius:10,display:"flex",justifyContent:"space-between",alignItems:"center",gap:10}}><div style={{minWidth:0}}><b style={{fontSize:12,display:"block",overflowWrap:"anywhere"}}>{doc.document_type||doc.original_name}</b><small style={muted}>{doc.status} · {new Date(doc.created_at).toLocaleDateString("en-GB")}</small></div>{doc.signedUrl?<a href={doc.signedUrl} target="_blank" rel="noreferrer" style={{whiteSpace:"nowrap",fontSize:12,fontWeight:700}}>Open ↗</a>:<small style={muted}>Unavailable</small>}</div>)}</div>}
            {selected.contact?.verification_comment&&<div style={{marginTop:13,padding:12,borderRadius:9,background:"var(--muted,rgba(148,163,184,.1))",fontSize:12}}><b>Previous review note</b><p style={{margin:"5px 0 0"}}>{selected.contact.verification_comment}</p></div>}
            {selected.status==="pending"||selected.status==="rejected"?<div style={{marginTop:20,paddingTop:16,borderTop:"1px solid var(--border,#e2e8f0)"}}><label style={{display:"block",fontSize:13,fontWeight:700,marginBottom:7}}>ILO review notes</label><textarea rows={3} value={notes[selected.id]||""} onChange={e=>setNotes(old=>({...old,[selected.id]:e.target.value}))} placeholder="Record document checks, stamp/signature observations or the corrections required…" style={{width:"100%"}}/><div style={{display:"flex",gap:9,flexWrap:"wrap",marginTop:11}}><button type="button" className="primary" disabled={busy===selected.id} onClick={()=>void decide(selected,"approve")}>{busy===selected.id?"Saving…":"✓ Approve placement"}</button><button type="button" disabled={busy===selected.id} onClick={()=>void decide(selected,"reject")}>Return for correction</button></div></div>:<div style={{marginTop:18,padding:13,borderRadius:9,background:"rgba(22,128,74,.08)",fontSize:13,color:"#166534"}}>This placement has been approved by the Attachment Office. The decision is retained in the review history.</div>}
          </>}
        </div>
      </div>}
    </section>
    <p style={{fontSize:11,...muted,margin:"-5px 2px 0"}}>Institutional verification is based on student-submitted placement details and supporting documents. Employer phone calls are not required for this workflow.</p>
  </main>;
}
