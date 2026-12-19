/**
 * PATCH /api/admin/teams/:teamId — admin-only team update (requirement 7).
 * Body: any of name, captain, headCoach, homeGround, titles, wins, losses, points.
 *
 * This handler deliberately creates no notifications. It applies ONE $set with the
 * fields that actually changed; the teams change stream turns that single write into one
 * grouped notification per subscriber, exactly as it does for a change made in mongosh.
 */
import { assertObjectId, HttpError, json, readJson, requireAdmin, route } from '@/lib/http';
import { teamUpdateSchema } from '@/lib/validation';
import { Team, toTeamDTO, type TeamDoc } from '@/models/Team';

type Ctx = { params: Promise<{ teamId: string }> };

export const PATCH = route<Ctx>(async (req, { params }) => {
  await requireAdmin(req);
  const { teamId } = await params;
  assertObjectId(teamId, 'team');
  const update = teamUpdateSchema.parse(await readJson(req));

  const current = await Team.findById(teamId).lean<TeamDoc>();
  if (!current) throw new HttpError(404, 'Unknown team');

  // Only write fields whose value really changes, so saving an unchanged form is a no-op.
  const changed = Object.fromEntries(
    Object.entries(update).filter(([key, value]) => current[key as keyof TeamDoc] !== value),
  );
  if (Object.keys(changed).length === 0) {
    return json({ team: toTeamDTO(current), changed: [] });
  }

  const team = await Team.findByIdAndUpdate(teamId, { $set: changed }, { returnDocument: 'after', runValidators: true }).lean<TeamDoc>();
  return json({ team: toTeamDTO(team!), changed: Object.keys(changed) });
});
