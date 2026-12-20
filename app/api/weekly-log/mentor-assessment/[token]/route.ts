import {NextRequest,NextResponse} from "next/server";
import {createHash} from "node:crypto";
import {createClient as createSupabaseClient} from "@supabase/supabase-js";
export const runtime="nodejs";
export async function POST(request:NextRequest,context:{params:Promise<{token:string}>}){
 try{
  const {token}=await context.params;if(!token||token.length<32||token.length>100)return NextResponse.json({error:"This workplace link is invalid."},{status:410});
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!key)return NextResponse.json({error:"Mentor assessment is not configured."},{status:503});
  const db=createSupabaseClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}});
  const hash=createHash("sha256").update(token).digest("hex");
  const {data:qr}=await db.from("supervisor_placement_qr_tokens").select("id,student_id,placement_id,created_by,expires_at,revoked_at").eq("token_hash",hash).maybeSingle();
  if(!qr||qr.revoked_at||!qr.created_by||new Date(qr.expires_at).getTime()<=Date.now())return NextResponse.json({error:"This workplace link has expired."},{status:410});const {data:issuer}=await db.from("profiles").select("role,is_active").eq("id",qr.created_by).maybeSingle();if(!issuer?.is_active||!["admin","ilo","hod","dilo"].includes(issuer.role))return NextResponse.json({error:"This QR was not issued by the Attachment Office."},{status:403});
  const {data:placement}=await db.from("placements").select("id,status").eq("id",qr.placement_id).eq("student_id",qr.student_id).maybeSingle();
  if(!placement||!["active","completed"].includes(placement.status))return NextResponse.json({error:"Only an approved attachment can be assessed."},{status:409});
  const form=await request.formData();
  const name=String(form.get("supervisorName")||"").trim(),signature=String(form.get("signature")||"").trim(),comment=String(form.get("comment")||"").trim(),date=String(form.get("date")||new Date().toISOString().slice(0,10)),didActivities=String(form.get("didActivitiesUnderSupervision")||"yes")==="yes";
  if(name.length<2||name.length>120||signature.length<2||signature.length>160||comment.length>3000||!/^d{4}-d{2}-d{2}$/.test(date))return NextResponse.json({error:"Enter the assessor's name, signature, date and a valid Yes/No assessment."},{status:400});
  const file=form.get("stamp");
  if(!(file instanceof File)||file.size===0)return NextResponse.json({error:"Upload the workplace's official stamp to complete the mentor assessment."},{status:400});
  let stampUrl:string|null=null;
  if(file instanceof File&&file.size>0){
   if(file.size>5*1024*1024||!["image/png","image/jpeg","image/webp"].includes(file.type))return NextResponse.json({error:"Stamp must be a PNG, JPEG or WebP image up to 5 MB."},{status:400});
   const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_");stampUrl="mentor-stamps/"+placement.id+"/"+Date.now()+"-"+safeName;
   const {error:uploadError}=await db.storage.from("attachment-documents").upload(stampUrl,new Uint8Array(await file.arrayBuffer()),{contentType:file.type,upsert:false});
   if(uploadError)return NextResponse.json({error:"Mentor stamp image could not be uploaded."},{status:500});
   const {error:docError}=await db.from("attachment_documents").insert({student_id:qr.student_id,placement_id:placement.id,uploaded_by:qr.created_by,bucket_id:"attachment-documents",object_path:stampUrl,original_name:file.name,mime_type:file.type,size_bytes:file.size,document_type:"Field Supervisor Stamp"});
   if(docError)return NextResponse.json({error:"Mentor stamp record could not be saved."},{status:500});
  }
  const payload={placement_id:placement.id,assessment_type:"mentor",assessor_type:"mentor",assessor_name:name,assessor_id:null,did_activities_under_supervision:didActivities,comments:comment||null,signature,assessment_date:date,assessed_at:new Date().toISOString(),stamp_url:stampUrl};
  const {data:existing}=await db.from("assessments").select("id").eq("placement_id",placement.id).eq("assessor_type","mentor").maybeSingle();
  const result=existing?await db.from("assessments").update(payload).eq("id",existing.id).select("id").single():await db.from("assessments").insert(payload).select("id").single();
  if(result.error)return NextResponse.json({error:"Mentor assessment could not be saved."},{status:500});
  return NextResponse.json({ok:true});
 }catch{return NextResponse.json({error:"Unable to save mentor assessment."},{status:500})}
}
