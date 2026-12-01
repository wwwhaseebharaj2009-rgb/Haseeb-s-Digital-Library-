import { useMemo } from 'react';
import { Award, ShieldCheck, Trophy } from 'lucide-react';
import type {
  CommunityProfile,
  ContributorBadge,
  ShareStat,
} from '../types/library';
import { CommunityAvatar } from './CommunityAvatar';

interface CommunityLeaderboardCardProps {
  profiles: CommunityProfile[];
  contributors: ContributorBadge[];
  shareStats: ShareStat[];
  currentUserId: string;
}

export function CommunityLeaderboardCard({
  profiles,
  contributors,
  shareStats,
  currentUserId,
}: CommunityLeaderboardCardProps) {
  const leaderboard = useMemo(() => {
    const profileMap = new Map(profiles.map((p) => [p.uid, p]));
    const contribMap = new Map(contributors.map((c) => [c.uid, c]));
    const shareMap = new Map(shareStats.map((s) => [s.uid, s]));

    const candidateUids = new Set<string>([
      ...contributors.map((c) => c.uid),
      ...shareStats.map((s) => s.uid),
    ]);

    return Array.from(candidateUids)
      .map((uid) => {
        const prof = profileMap.get(uid);
        if (prof?.leaderboardOptOut) return null;

        const approved = contribMap.get(uid)?.approvedCount ?? 0;
        const shares = shareMap.get(uid)?.shareCount ?? 0;
        // Auditable real score: approved contributions * 25 + verified shares * 5
        const score = approved * 25 + shares * 5;
        if (score <= 0) return null;

        return {
          uid,
          name:
            prof?.displayName ||
            contribMap.get(uid)?.displayName ||
            shareMap.get(uid)?.displayName ||
            'Student',
          badge: contribMap.get(uid)?.badge || shareMap.get(uid)?.badge || 'Active Scholar',
          approved,
          shares,
          score,
          profile: prof,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);
  }, [profiles, contributors, shareStats]);

  if (leaderboard.length === 0) return null;

  return (
    <section
      aria-label="Student Community Leaderboard"
      className="rounded-2xl border border-amber-200/80 bg-white p-5 sm:p-6 space-y-4 shadow-2xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
            <Trophy className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Verified Student Leaderboard
            </h2>
            <p className="text-xs text-slate-500">
              Ranked by verified admin-approved contributions &amp; resource shares · Privacy opt-out respected
            </p>
          </div>
        </div>
        <span className="text-xs font-semibold text-emerald-800 inline-flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
          Anti-spam verified
        </span>
      </div>

      <ol className="divide-y divide-slate-100">
        {leaderboard.map((entry, idx) => {
          const isMe = entry.uid === currentUserId;
          return (
            <li
              key={entry.uid}
              className={`py-3 flex items-center justify-between gap-3 ${
                isMe ? 'bg-emerald-50/70 -mx-3 px-3 rounded-xl' : ''
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold font-mono-tabular shrink-0 ${
                    idx === 0
                      ? 'bg-amber-400 text-emerald-950'
                      : idx === 1
                      ? 'bg-slate-200 text-slate-800'
                      : idx === 2
                      ? 'bg-orange-200 text-orange-950'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {idx + 1}
                </span>

                <CommunityAvatar
                  name={entry.name}
                  avatarType={entry.profile?.avatarType}
                  avatarIcon={entry.profile?.avatarIcon}
                  avatarColor={entry.profile?.avatarColor}
                  avatarUrl={entry.profile?.avatarUrl}
                  size="sm"
                />

                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate">
                    {entry.name} {isMe ? '(You)' : ''}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {entry.badge} · {entry.approved} approved · {entry.shares} shares
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center gap-1 font-mono-tabular text-sm font-extrabold text-emerald-900 shrink-0">
                <Award className="w-4 h-4 text-amber-600" aria-hidden="true" />
                {entry.score} pts
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
