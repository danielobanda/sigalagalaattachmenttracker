import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, service=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key||!service) return NextResponse.json({error:"Supervisor QR service is not configured."},{status:503});
  const session=createServerClient(url,key,{cookies:{getAll:()=>request.cookies.getAll(),setAll:()=>{}}});
  const {data:{user},error}=await session.auth.getUser();
  if(error||!user) return NextResponse.json({error:"Sign in to create a supervisor QR."},{status:401});
  const admin=createSupabaseClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data:student}=await admin.from("students").select("id").eq("profile_id",user.id).maybeSingle();
  if(!student) return NextResponse.json({error:"Student record not found."},{status:403});
  const {data:placement}=await admin.from("placements").select("id,start_date,end_date,status").eq("student_id",student.id).order("created_at",{ascending:false}).limit(1).maybeSingle();
  if(!placement||placement.status!=="active"||!placement.end_date) return NextResponse.json({error:"An active, institution-approved placement is required."},{status:409});
  const {data:existing,error:readError}=await admin.from("supervisor_placement_qr_tokens").select("token_value,expires_at,revoked_at").eq("placement_id",placement.id).maybeSingle();
  if(readError) return NextResponse.json({error:"Could not retrieve the workplace QR."},{status:500});
  let token=existing?.token_value;
  if(existing && (existing.revoked_at||new Date(existing.expires_at).getTime()<=Date.now())) return NextResponse.json({error:"The existing workplace QR has expired or been revoked. Contact the Attachment Office."},{status:410});
  if(!token) {
    token=randomBytes(32).toString("base64url");
    const hash=createHash("sha256").update(token).digest("hex");
    const expiresAt=new Date(new Date(placement.end_date+"T00:00:00+03:00").getTime()+86400000).toISOString();
    const {error:insertError}=await admin.from("supervisor_placement_qr_tokens").insert({placement_id:placement.id,student_id:student.id,token_hash:hash,token_value:token,created_by:user.id,expires_at:expiresAt});
    if(insertError) return NextResponse.json({error:"Could not create the workplace QR."},{status:500});
  }
  const origin=process.env.NEXT_PUBLIC_SITE_URL||request.nextUrl.origin;
  return NextResponse.json({url:origin+"/weekly-review/"+token,expiresAt:existing?.expires_at||placement.end_date});
}
