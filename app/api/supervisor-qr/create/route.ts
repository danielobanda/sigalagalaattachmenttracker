import {NextRequest,NextResponse} from "next/server";
export const runtime="nodejs";
export async function POST(_request:NextRequest){return NextResponse.json({error:"Student-generated daily supervisor QR codes are retired. The ILO or System Admin issues workplace QR links from /workstation-qr."},{status:410})}
