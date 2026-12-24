/*
 * GET/HEAD /api/health: the dashboard's connectivity probe (E8, lib/dashboard/connection.ts). An empty 204 that is
 * never cached, with no database or auth call, so asking costs nothing and an answer means only "the network is up".
 */

const answer = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export const GET = answer;
export const HEAD = answer;
