"use client";
import { jsPDF } from "jspdf";
import {useEffect,useState} from "react";
import {Download,Save} from "lucide-react";
type Report=Record<string,string>;
const fields:[keyof Report,string,string][]=[
 ["org_background","Organisation Background","Describe the organisation, its history, mandate and main operations."],
 ["org_structure","Organisation Structure","Describe the organisation's departments, leadership and reporting structure."],
 ["purpose","Purpose of the Attachment","Explain the purpose and objectives of your industrial attachment."],
 ["challenges","Challenges Encountered","Describe the challenges experienced during attachment."],
 ["resolutions","Resolutions","Explain how the challenges were addressed."],
 ["findings","Findings","Summarise your observations and findings."],
 ["recommendations","Recommendations","Provide practical recommendations based on your experience."],
 ["conclusions","Conclusions","Conclude what you achieved and learned during attachment."]
];
export function FinalReportPage(){
 const [report,setReport]=useState<Report>({}),[data,setData]=useState<any>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[notice,setNotice]=useState("");
 async function load(){await fetch("/api/student/resolve-account",{method:"POST",headers:{"Content-Type":"application/json"}});const r=await fetch("/api/final-report",{cache:"no-store"});const j=await r.json();if(!r.ok)throw new Error(j.error||"Could not load report.");setData(j);setReport(j.report||{})}
 useEffect(()=>{void load().catch(e=>setNotice(e.message)).finally(()=>setLoading(false))},[]);
 function generatePdf(){
  if(!data)return;
  const doc=new jsPDF({orientation:"portrait",unit:"mm",format:"a4"});
  const pageWidth=210,margin=25,maxWidth=160,lineHeight=6.35;
  let y=26;
  const addPage=()=>{doc.addPage();y=26};
  const addParagraph=(value:string,indent=0)=>{const safe=String(value||"Not completed.");const lines=doc.splitTextToSize(safe,maxWidth-indent);doc.setFont("times","normal");doc.setFontSize(12);for(const line of lines){if(y>270)addPage();doc.text(line,margin+indent,y);y+=lineHeight}y+=4};
  const addSection=(heading:string,value:string)=>{addPage();doc.setFont("times","bold");doc.setFontSize(13);doc.text(heading,margin,y);y+=12;addParagraph(value)};
  doc.setFont("times","bold");doc.setFontSize(16);doc.text("SIGALAGALA NATIONAL POLYTECHNIC",pageWidth/2,65,{align:"center"});
  doc.setFontSize(14);doc.text("INDUSTRIAL ATTACHMENT FINAL REPORT",pageWidth/2,91,{align:"center"});
  doc.setFont("times","normal");doc.setFontSize(12);
  const cover=[["Student",data.student?.full_name],["Registration Number",data.student?.admission_number],["Course",data.student?.course],["Organisation",data.placement?.organizations?.name],["Attachment Period",(data.placement?.start_date||"")+" to "+(data.placement?.end_date||"")]];
  let cy=130;for(const [label,value] of cover){doc.text(label+": "+String(value||"—"),pageWidth/2,cy,{align:"center"});cy+=10}
  addPage();doc.setFont("times","bold");doc.setFontSize(14);doc.text("TABLE OF CONTENTS",margin,y);y+=14;doc.setFont("times","normal");doc.setFontSize(12);
  const contents=["Declaration","Organisation Background","Organisation Structure","Detailed Description of Daily Activities","Purpose of the Attachment","Challenges Encountered","Resolutions","Findings","Recommendations","Conclusions"];
  for(const item of contents){if(y>270)addPage();doc.text(item,margin,y);y+=9}
  addSection("DECLARATION","I declare that this industrial attachment report is my own work and is a true record of the training undertaken at "+(data.placement?.organizations?.name||"the organisation")+".\nStudent: "+(data.student?.full_name||"")+"\nSignature: "+(data.declaration?.signature||"Not yet signed")+"\nDate: "+(data.declaration?.signed_at?new Date(data.declaration.signed_at).toLocaleDateString("en-GB"):"Not yet signed"));
  addSection("1. ORGANISATION BACKGROUND",report.org_background||"Not completed.");
  addSection("2. ORGANISATION STRUCTURE",report.org_structure||"Not completed.");
  addPage();doc.setFont("times","bold");doc.setFontSize(13);doc.text("3. DETAILED DESCRIPTION OF DAILY ACTIVITIES",margin,y);y+=12;
  const weeks=data.approvedWeeks||{};const weekKeys=Object.keys(weeks).sort((a,b)=>Number(a)-Number(b));
  if(!weekKeys.length)addParagraph("No approved weekly training logs have been recorded yet.");
  for(const wk of weekKeys){if(y>265)addPage();doc.setFont("times","bold");doc.setFontSize(12);doc.text("Week "+wk,margin,y);y+=9;for(const entry of weeks[wk]){addParagraph(entry.entry_date+" · "+(entry.time_in||"—")+" – "+(entry.time_out||"—"));addParagraph(entry.activity||"");if(entry.learnings)addParagraph("Learning outcomes: "+entry.learnings,4);if(entry.challenges)addParagraph("Challenges: "+entry.challenges,4)}}
  addSection("4. PURPOSE OF THE ATTACHMENT",report.purpose||"Not completed.");
  addSection("5. CHALLENGES ENCOUNTERED",report.challenges||"Not completed.");
  addSection("6. RESOLUTIONS",report.resolutions||"Not completed.");
  addSection("7. FINDINGS",report.findings||"Not completed.");
  addSection("8. RECOMMENDATIONS",report.recommendations||"Not completed.");
  addSection("9. CONCLUSIONS",report.conclusions||"Not completed.");
  const totalPages=doc.getNumberOfPages();for(let page=1;page<=totalPages;page++){doc.setPage(page);doc.setFont("times","normal");doc.setFontSize(9);doc.text("Page "+page+" of "+totalPages,pageWidth/2,287,{align:"center"})}
  const reg=String(data.student?.admission_number||"Student").replace(/[^a-zA-Z0-9_-]/g,"_");doc.save("Sigalagala-Attachment-Report-"+reg+".pdf");
 }
 async function save(){setBusy(true);setNotice("");try{const r=await fetch("/api/final-report",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(report)});const j=await r.json();if(!r.ok)throw new Error(j.error||"Save failed.");setNotice(j.message||"Report saved.")}catch(e:any){setNotice(e.message)}finally{setBusy(false)}}
 if(loading)return <div className="loading">Loading your final report…</div>;
 if(!data)return <main className="pageShell"><section className="panel"><h1>Final Attachment Report</h1><p>{notice}</p></section></main>;
 const org=data.placement?.organizations?.name||"Organisation";
 const weeks=data.approvedWeeks||{};
 return <main className="pageShell finalReportPage">
 <div className="pageHeading noPrint"><div><h1>Final Attachment Report</h1><p>Approved weekly training logs are automatically included in the daily activities section.</p></div><button className="secondaryAction" onClick={generatePdf}><Download size={15}/>Download PDF</button></div>
 {notice&&<div className="complianceNotice noPrint" role="status">{notice}</div>}
 <section className="panel noPrint"><div className="panelTitle"><div><b>Report sections</b><small>Complete the editable sections, then save your report.</small></div></div>
 {fields.map(([key,label,hint])=><label className="reportEditor" key={key}>{label}<textarea rows={5} value={report[key]||""} onChange={e=>setReport(v=>({...v,[key]:e.target.value}))} placeholder={hint}/></label>)}
 <button className="primary" onClick={()=>void save()} disabled={busy}><Save size={15}/>{busy?"Saving…":"Save report"}</button></section>
 <article className="printReport">
 <section className="printCover"><img src="/sigalagala-crest.jpg" alt="Sigalagala crest"/><h1>SIGALAGALA NATIONAL POLYTECHNIC</h1><h2>INDUSTRIAL ATTACHMENT FINAL REPORT</h2><p><b>Student:</b> {data.student?.full_name}</p><p><b>Registration Number:</b> {data.student?.admission_number}</p><p><b>Course:</b> {data.student?.course}</p><p><b>Organisation:</b> {org}</p><p><b>Attachment Period:</b> {data.placement?.start_date} to {data.placement?.end_date}</p></section>
 <section className="printPage"><h1>TABLE OF CONTENTS</h1><ol>{["Declaration","Organisation Background","Organisation Structure","Detailed Description of Daily Activities","Purpose of the Attachment","Challenges Encountered","Resolutions","Findings","Recommendations","Conclusions"].map(x=><li key={x}>{x}</li>)}</ol></section>
 <section className="printPage"><h1>DECLARATION</h1><p>I declare that this industrial attachment report is my own work and is a true record of the training undertaken at {org}.</p><p>Student: {data.student?.full_name}</p><p>Signature: {data.declaration?.signature||"Not yet signed"}</p><p>Date: {data.declaration?.signed_at?new Date(data.declaration.signed_at).toLocaleDateString("en-GB"):"Not yet signed"}</p></section>
 <section className="printPage"><h1>1. ORGANISATION BACKGROUND</h1><p>{report.org_background||"Not completed."}</p></section>
 <section className="printPage"><h1>2. ORGANISATION STRUCTURE</h1><p>{report.org_structure||"Not completed."}</p></section>
 <section className="printPage"><h1>3. DETAILED DESCRIPTION OF DAILY ACTIVITIES</h1>{Object.keys(weeks).length?Object.keys(weeks).sort((a,b)=>Number(a)-Number(b)).map(w=><div key={w}><h2>Week {w}</h2>{weeks[w].map((entry:any)=><div className="printLog" key={entry.entry_date}><h3>{entry.entry_date} · {entry.time_in||"—"} – {entry.time_out||"—"}</h3><p>{entry.activity}</p>{entry.learnings&&<p><b>Learning outcomes:</b> {entry.learnings}</p>}{entry.challenges&&<p><b>Challenges:</b> {entry.challenges}</p>}</div>)}</div>):<p>No approved weekly training logs have been recorded yet.</p>}</section>
 {fields.slice(2).map(([key,label])=><section className="printPage" key={key}><h1>{label.toUpperCase()}</h1><p>{report[key]||"Not completed."}</p></section>)}
 </article>
 </main>
}
