import { useMemo, useState } from 'react';
import { Calendar, Clock, Flame, Target, Trophy } from 'lucide-react';
import { QG_ALL_DECISION_IDS } from '../data/queensGambitRepertoire';
import { formatLatencySeconds } from '../engine/cognitiveEngine';
import { computeStreakStats, getDateKey } from '../engine/profileStore';
import { getScheduleSummary } from '../engine/sessionQueue';
import type { ProgressMap, UserProfile } from '../types/opening';

export interface ActivityStatsViewProps {
  profile: UserProfile;
  progress: ProgressMap;
  onChangeDailyGoal: (goal: number) => void;
}

const GOAL_OPTIONS = [10, 15, 25];

function activityCellClass(reviews: number): string {
  if (reviews === 0) return 'bg-[#25221d] border-[#ece0cc]/8';
  if (reviews < 5) return 'bg-[#528c62]/35 border-[#528c62]/45';
  if (reviews < 12) return 'bg-[#528c62]/70 border-[#67a978]/60';
  return 'bg-[#67a978] border-[#67a978]';
}

export function ActivityStatsView({
  profile,
  progress,
  onChangeDailyGoal,
}: ActivityStatsViewProps) {
  const [today] = useState(() => new Date());
  const streak = useMemo(() => computeStreakStats(profile, today), [profile, today]);
  const schedule = useMemo(
    () => getScheduleSummary(progress, QG_ALL_DECISION_IDS, profile, today),
    [progress, profile, today]
  );
  const maxForecastCount = Math.max(
    1,
    ...schedule.forecast7Days.map((d) => d.count)
  );

  const avgDecisionMs = useMemo(() => {
    const valid = Object.values(progress).filter((r) => r.avgLatencyMs > 0);
    if (valid.length === 0) return 0;
    return Math.round(
      valid.reduce((acc, r) => acc + r.avgLatencyMs, 0) / valid.length
    );
  }, [progress]);

  // 8 weeks (56 days) grid arranged as 8 columns x 7 days
  const calendarDays = useMemo(() => {
    const list: Array<{
      dateKey: string;
      label: string;
      reviews: number;
      correct: number;
    }> = [];

    for (let offset = 55; offset >= 0; offset -= 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - offset);
      const key = getDateKey(d);
      const act = profile.dailyStats[key];
      const label = d.toLocaleDateString('ru-RU', {
        day: 'numeric',
        month: 'short',
      });
      list.push({
        dateKey: key,
        label,
        reviews: act?.reviews ?? 0,
        correct: act?.correct ?? 0,
      });
    }
    return list;
  }, [profile.dailyStats, today]);

  const goalPct = Math.min(
    100,
    Math.round((streak.todayReviews / streak.dailyGoal) * 100)
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {/* Цель на день */}
        <div className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs text-[#a89e8e]">
              <Target className="h-3.5 w-3.5 text-[#67a978]" />
              Выполнено сегодня
            </span>
            <div className="flex gap-1">
              {GOAL_OPTIONS.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => onChangeDailyGoal(g)}
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                    streak.dailyGoal === g
                      ? 'bg-[#528c62]/20 text-[#67a978] ring-1 ring-[#528c62]/40'
                      : 'text-[#a89e8e] hover:text-[#f2ece1]'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#f2ece1]">
            {streak.todayReviews} / {streak.dailyGoal}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#25221d]">
            <div
              className="h-full rounded-full bg-[#67a978] transition-all duration-300"
              style={{ width: `${goalPct}%` }}
            />
          </div>
        </div>

        {/* Серия дней */}
        <div className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-4">
          <div className="inline-flex items-center gap-1.5 text-xs text-[#a89e8e]">
            <Flame className="h-3.5 w-3.5 text-[#d4a253]" />
            Серия дней
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#d4a253]">
            {streak.currentStreak} дн.
          </div>
          <div className="mt-1 text-xs text-[#a89e8e]">
            Лучшая серия: {streak.bestStreak} дн.
          </div>
        </div>

        {/* Рекорд блиц-интуиции */}
        <div className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-4">
          <div className="inline-flex items-center gap-1.5 text-xs text-[#a89e8e]">
            <Trophy className="h-3.5 w-3.5 text-[#d4a253]" />
            Рекорд в блице (60с)
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#f2ece1]">
            {profile.blitzBestScore}
          </div>
          <div className="mt-1 text-xs text-[#a89e8e]">
            Очки за один забег
          </div>
        </div>

        {/* Средняя скорость */}
        <div className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-4">
          <div className="inline-flex items-center gap-1.5 text-xs text-[#a89e8e]">
            <Clock className="h-3.5 w-3.5 text-[#6b96b8]" />
            Средняя скорость
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#6b96b8]">
            {avgDecisionMs > 0 ? formatLatencySeconds(avgDecisionMs) : '—'}
          </div>
          <div className="mt-1 text-xs text-[#a89e8e]">
            Время отклика FSRS
          </div>
        </div>
      </div>

      {/* 8-недельная тепловая карта активности */}
      <section className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#67a978]" />
            <h3 className="font-serif-title text-sm font-semibold text-[#f2ece1]">
              Активность за последние 8 недель
            </h3>
          </div>
          <span className="text-xs text-[#a89e8e]">
            Наведите на день, чтобы увидеть число повторений
          </span>
        </div>

        <div className="grid grid-cols-14 gap-1.5 sm:grid-cols-28">
          {calendarDays.map((day) => (
            <div
              key={day.dateKey}
              title={`${day.label}: ${day.reviews} повторений (верно: ${day.correct})`}
              className={`aspect-square rounded border transition ${activityCellClass(
                day.reviews
              )}`}
            />
          ))}
        </div>
      </section>

      {/* Прогноз повторений на 7 дней */}
      <section className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#6b96b8]" />
            <h3 className="font-serif-title text-sm font-semibold text-[#f2ece1]">
              Прогноз повторений на 7 дней
            </h3>
          </div>
          <span className="text-xs text-[#a89e8e]">
            На консолидации сейчас: {schedule.lockedCount}
          </span>
        </div>

        <div className="grid grid-cols-7 gap-2.5">
          {schedule.forecast7Days.map((day) => {
            const heightPct =
              day.count > 0
                ? Math.max(18, Math.round((day.count / maxForecastCount) * 100))
                : 6;
            return (
              <div
                key={day.dateKey}
                className="flex flex-col items-center gap-1.5"
              >
                <span className="font-mono text-xs font-semibold text-[#f2ece1]">
                  {day.count}
                </span>
                <div className="flex h-16 w-full items-end justify-center rounded-lg bg-[#161411] p-1">
                  <div
                    className={`w-full rounded-sm transition-all ${
                      day.count > 0 ? 'bg-[#6b96b8]' : 'bg-[#25221d]'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="text-[11px] text-[#a89e8e]">{day.label}</span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
