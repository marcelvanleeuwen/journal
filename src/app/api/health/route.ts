// Health check for Flux Orbit. Does not reveal any journal data.
export function GET() {
  return Response.json({ status: "ok" });
}
