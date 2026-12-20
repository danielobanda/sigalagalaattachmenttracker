import {NextRequest,NextResponse} from "next/server";
export const runtime="nodejs";
const retired=()=>NextResponse.json({error:"Daily supervisor approvals have been replaced by weekly digital logbook review. Use the workstation QR link issued by the ILO or System Admin."},{status:410});
export async function GET(_request:NextRequest,_context:{params:Promise<{token:string}>}){return retired()}
export async function POST(_request:NextRequest,_context:{params:Promise<{token:string}>}){return retired()}
