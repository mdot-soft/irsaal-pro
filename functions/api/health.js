export async function onRequest(context) {
  return Response.json({
    ok: true,
    app: "IRSAAL PRO",
    status: "Pages Functions Working"
  });
}
