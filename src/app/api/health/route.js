export const runtime='nodejs';
export async function GET(){return Response.json({ok:true,service:'local-seo-toolkit',mode:process.env.NEXT_PUBLIC_SUPABASE_URL?'supabase':'local',time:new Date().toISOString()});}
