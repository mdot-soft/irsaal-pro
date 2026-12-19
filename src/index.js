export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,Authorization' };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (url.pathname === '/api/health') return Response.json({ ok: true, app: 'IRSAAL PRO', status: 'starter' }, { headers: cors });
    if (url.pathname === '/api/config') return Response.json({ appName: 'IRSAAL PRO', provider: 'WhatsApp Business Platform', messagingEnabled: false, note: 'Configure Meta credentials and approved templates before enabling sends.' }, { headers: cors });
    return new Response('IRSAAL PRO API is running. Use /api/health or /api/config.', { headers: cors });
  }
};
