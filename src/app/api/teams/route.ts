/** GET /api/teams — all 10 teams (public data). */
import { json, route } from '@/lib/http';
import { Team, toTeamDTO, type TeamDoc } from '@/models/Team';

export const GET = route(async () => {
  const teams = await Team.find().sort({ titles: -1, name: 1 }).lean<TeamDoc[]>();
  return json({ teams: teams.map(toTeamDTO) });
});
