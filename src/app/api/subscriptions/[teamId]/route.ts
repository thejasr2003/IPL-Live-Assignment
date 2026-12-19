/**
 * PUT    /api/subscriptions/:teamId  { fields?: string[] } — follow a team, or change which
 *                                    fields you follow ([] or omitted = Everything).
 * DELETE /api/subscriptions/:teamId  — unfollow.
 * Both are idempotent and return the user's full subscription list.
 */
import { assertObjectId, HttpError, json, readJson, requireUser, route } from '@/lib/http';
import { subscriptionSchema } from '@/lib/validation';
import { Team } from '@/models/Team';
import { User, toUserDTO, type UserDoc } from '@/models/User';

type Ctx = { params: Promise<{ teamId: string }> };

export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser(req);
  const { teamId } = await params;
  assertObjectId(teamId, 'team');
  const { fields } = subscriptionSchema.parse(await readJson(req, { optional: true }));
  if (!(await Team.exists({ _id: teamId }))) throw new HttpError(404, 'Unknown team');

  // Update the fields if already following; otherwise add the subscription. Each step is
  // a single atomic update, so double clicks or two tabs cannot create duplicates.
  const updated = await User.updateOne(
    { _id: user._id, 'subscriptions.team': teamId },
    { $set: { 'subscriptions.$.fields': fields } },
  );
  if (updated.matchedCount === 0) {
    await User.updateOne(
      { _id: user._id, 'subscriptions.team': { $ne: teamId } },
      { $push: { subscriptions: { team: teamId, fields } } },
    );
  }
  const fresh = await User.findById(user._id).lean<UserDoc>();
  return json({ user: toUserDTO(fresh!) });
});

export const DELETE = route<Ctx>(async (req, { params }) => {
  const user = await requireUser(req);
  const { teamId } = await params;
  assertObjectId(teamId, 'team');
  const fresh = await User.findByIdAndUpdate(
    user._id,
    { $pull: { subscriptions: { team: teamId } } },
    { returnDocument: 'after' },
  ).lean<UserDoc>();
  return json({ user: toUserDTO(fresh!) });
});
