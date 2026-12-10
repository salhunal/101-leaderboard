'use client';
import { useMemo } from 'react';
import { getMonthYearLabel } from '@/lib/scoring';

export default function MonthFilter({ games, selectedMonth, setSelectedMonth }) {
  const months = useMemo(
    () => [...new Set(games.map((game) => game.date.slice(0, 7)))].sort().reverse(),
    [games]
  );

  if (months.length < 2) return null;
  return (
    <div className="flex gap-2 mb-4 overflow-x-auto pb-1">
      {['all', ...months].map((m) => (
        <button
          key={m}
          onClick={() => setSelectedMonth(m)}
          aria-pressed={selectedMonth === m}
          className="px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap"
          style={{
            background: selectedMonth === m ? 'var(--accent)' : 'var(--surface)',
            color: selectedMonth === m ? '#fff' : 'var(--muted)',
            border: '1px solid var(--border)',
          }}
        >
          {m === 'all' ? 'Tümü' : getMonthYearLabel(m + '-01')}
        </button>
      ))}
    </div>
  );
}
