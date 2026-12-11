'use client';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { useGames } from '@/hooks/useGames';
import { usePlayers } from '@/hooks/usePlayers';
import { useSettings } from '@/hooks/useSettings';
import MonthFilter from '@/components/MonthFilter';
import { sortedLeaderboard, calcBadges, calcScores, gamesForMonth, getMonthlyLastPlace, getMonthYearLabel, todayISO } from '@/lib/scoring';
import { useState } from 'react';

const RANK_STYLES = {
  1: { bg: '#451a03', color: '#f59e0b', badge: '🥇' },
  2: { bg: '#1e293b', color: '#94a3b8', badge: '🥈' },
  3: { bg: '#2c1810', color: '#cd7c2f', badge: '🥉' },
};

function Avatar({ name, photoURL, sizePx = 48, borderColor = 'var(--border)', extraStyle = {} }) {
  const [err, setErr] = useState(false);
  const base = {
    width: sizePx,
    height: sizePx,
    minWidth: sizePx,
    minHeight: sizePx,
    borderRadius: '50%',
    objectFit: 'cover',
    flexShrink: 0,
    border: `2px solid ${borderColor}`,
    ...extraStyle,
  };
  if (photoURL && !err)
    return <img src={photoURL} alt={name} style={base} onError={() => setErr(true)} />;
  return (
    <div
      style={{
        ...base,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--surface2)',
        color: borderColor,
        fontWeight: 'bold',
        fontSize: sizePx * 0.4,
      }}
    >
      {name[0]}
    </div>
  );
}

export default function LeaderboardPage() {
  const { isAdmin } = useAuth();
  const { games, loading: gLoading } = useGames();
  const { players, loading: pLoading } = usePlayers();
  const { settings } = useSettings();
  const [selectedMonth, setSelectedMonth] = useState('all');

  const filteredGames = gamesForMonth(games, selectedMonth);

  if (gLoading || pLoading)
    return (
      <p className="text-center mt-20" style={{ color: 'var(--muted)' }}>
        Yükleniyor...
      </p>
    );

  const playerNames = players.map((p) => p.name);
  const board = sortedLeaderboard(playerNames, filteredGames);
  const scores = calcScores(playerNames, filteredGames);

  // Tüm oyunlar seçiliyken kartlar İstanbul takvimindeki güncel ayı gösterir.
  const thisMonth = selectedMonth === 'all' ? todayISO().slice(0, 7) : selectedMonth;
  const monthGames = gamesForMonth(games, thisMonth);
  const monthScores = calcScores(playerNames, monthGames);
  const monthBoard = playerNames
    .filter((n) => monthScores[n]?.total >= 1)
    .sort((a, b) => {
      const avgA = monthScores[a].total > 0 ? monthScores[a].pts / monthScores[a].total : 0;
      const avgB = monthScores[b].total > 0 ? monthScores[b].pts / monthScores[b].total : 0;
      return avgA - avgB;
    });
  const monthLast = getMonthlyLastPlace(monthScores);
  const monthWinner = monthBoard[monthBoard.length - 1];
  const showWinner = monthLast.equalAverage.length < monthBoard.length;
  const monthName = getMonthYearLabel(`${thisMonth}-01`).split(' ')[0];
  const mostPlayed = Math.max(0, ...monthBoard.map((name) => monthScores[name].total));
  const longestStreak = Math.max(0, ...monthBoard.map((name) => monthScores[name].maxStreak));
  const mostPlayedNames = monthBoard.filter((name) => monthScores[name].total === mostPlayed);
  const streakNames = monthBoard.filter((name) => monthScores[name].maxStreak === longestStreak);
  const averageFormat = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 });
  const rateFormat = new Intl.NumberFormat('tr-TR', { style: 'percent', maximumFractionDigits: 1 });

  function getPhoto(name) {
    return players.find((p) => p.name === name)?.photoURL || null;
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-2xl font-bold">{settings.appName}</h1>
          <p style={{ color: 'var(--muted)' }} className="text-sm mt-0.5">
            {filteredGames.length} oyun oynandı
          </p>
        </div>
        <span className="text-3xl">⭐</span>
      </div>

      {/* Ayın kartları */}
      {monthBoard.length > 1 && (
        <div className={`grid gap-3 mb-5 ${showWinner ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {showWinner && <div
            className="rounded-2xl p-4 flex flex-col items-center text-center"
            style={{
              background: 'linear-gradient(135deg, #451a03, #78350f)',
              border: '2px solid #f59e0b',
            }}
          >
            <p className="text-xs font-bold mb-2" style={{ color: '#f59e0b' }}>
              {monthName.toLocaleUpperCase('tr-TR')} KRALI 👑
            </p>
            <Avatar
              name={monthWinner}
              photoURL={getPhoto(monthWinner)}
              sizePx={64}
              borderColor="#f59e0b"
              extraStyle={{ marginBottom: '8px' }}
            />
            <p className="font-bold text-sm mt-1">{monthWinner}</p>
            <p className="text-xs mt-0.5" style={{ color: '#fbbf24' }}>
              {monthScores[monthWinner]?.pts} puan
            </p>
          </div>}
          <section
            className="rounded-2xl p-4 flex flex-col items-center text-center"
            style={{ background: 'linear-gradient(135deg, #1a0505, #450a0a)', border: '2px solid #ef4444' }}
          >
            <h2 className="text-xs font-bold mb-2" style={{ color: '#fca5a5' }}>
              {monthName} Ayı {monthLast.last.length > 1 ? 'Ortak Sonuncuları' : 'Sonuncusu'}
            </h2>
            <ul className="flex flex-wrap justify-center gap-2">
              {monthLast.last.map((player) => (
                <li key={player.name} className="flex flex-col items-center">
                  <Avatar name={player.name} photoURL={getPhoto(player.name)} sizePx={monthLast.last.length > 1 ? 40 : 64} borderColor="#ef4444" />
                  <span className="font-bold text-sm mt-1 break-all">{player.name}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs mt-1" style={{ color: '#fca5a5' }}>
              {averageFormat.format(monthLast.last[0].pts / monthLast.last[0].total)} puan/maç
            </p>
          </section>
          {(monthLast.equalAverage.length > 1 || monthLast.roundedAverageTies.length > 0) && (
            <div className={`rounded-xl px-3 py-2 text-xs ${showWinner ? 'col-span-2' : ''}`} style={{ background: 'var(--surface2)', color: 'var(--text)' }}>
              {monthLast.equalAverage.length > 1 ? (
                <>
                  <p>{monthLast.last.length > 1
                    ? 'Ortalaması en düşük olanlar arasında dördüncü bitirme oranı da eşit olan oyuncular son sırayı paylaşıyor.'
                    : 'Ortalama eşit olduğu için dördüncü bitirme oranı daha yüksek olan oyuncu sonuncu.'}</p>
                  <p className="mt-1" style={{ color: 'var(--muted)' }}>
                    {monthLast.equalAverage.map((player) => `${player.name} ${rateFormat.format(player.lasts / player.total)} (${player.lasts}/${player.total})`).join(' · ')}
                  </p>
                </>
              ) : (
                <>
                  <p>Tabloda ortalamalar aynı görünüyor. Sonuncu, yuvarlama öncesinde ortalaması daha düşük olan oyuncu.</p>
                  <p className="mt-1" style={{ color: 'var(--muted)' }}>
                    {[monthLast.last[0], ...monthLast.roundedAverageTies].map((player) =>
                      `${player.name} ${averageFormat.format(player.pts / player.total)} (${player.pts}/${player.total})`
                    ).join(' · ')}
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      )}

      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <MonthFilter games={games} selectedMonth={selectedMonth} setSelectedMonth={setSelectedMonth} />
        </div>
        {isAdmin && (
          <Link
            href={{ pathname: '/admin', query: selectedMonth === 'all' ? {} : { ay: selectedMonth } }}
            className="mb-4 inline-flex min-h-9 shrink-0 items-center px-3 rounded-lg text-sm font-semibold whitespace-nowrap focus-visible:outline focus-visible:outline-2"
            style={{ background: 'var(--accent)', color: '#fff' }}
          >
            + Maç ekle
          </Link>
        )}
      </div>
      {monthBoard.length > 0 && (
        <section className="mb-4 rounded-2xl p-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
          <h2 className="font-semibold mb-2">{getMonthYearLabel(`${thisMonth}-01`)} özeti</h2>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt style={{ color: 'var(--muted)' }}>En çok oynayan</dt>
              <dd>{mostPlayedNames.join(', ')} · {mostPlayed} maç</dd>
            </div>
            <div>
              <dt style={{ color: 'var(--muted)' }}>En uzun galibiyet serisi</dt>
              <dd>{longestStreak > 0 ? `${streakNames.join(', ')} · ${longestStreak} maç` : '—'}</dd>
            </div>
          </dl>
        </section>
      )}

      <div className="mb-3">
        <h2 className="font-semibold">Sıralama</h2>
        <details className="text-sm" style={{ color: 'var(--muted)' }}>
          <summary className="cursor-pointer underline underline-offset-2">Nasıl hesaplanıyor?</summary>
          <p className="mt-1">Sıralama, maç başına ortalama puana göre yapılır. Tablodaki ortalamalar bir ondalık basamağa yuvarlanır.</p>
          <p className="mt-1">Ayın sonuncusu yuvarlama öncesindeki en düşük ortalamaya göre belirlenir. Eşitlikte dördüncü bitirme oranı daha yüksek olan sonuncudur. Bu oran da eşitse sonunculuk paylaşılır.</p>
        </details>
      </div>
      {board.length === 0 ? (
        <div className="text-center mt-10" style={{ color: 'var(--muted)' }}>
          <p className="text-4xl mb-3">🃏</p>
          <p>
            {selectedMonth === 'all' ? 'Henüz yeterli oyun yok.' : 'Bu ay henüz yeterli oyun yok.'}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {board.map((player) => {
            const style = RANK_STYLES[player.rank] || {};
            const wr = player.total > 0 ? Math.round((player.wins / player.total) * 100) : 0;
            const badges = calcBadges(player.name, scores);
            return (
              <Link
                key={player.name}
                href={{ pathname: '/stats', query: { oyuncu: player.name, ay: selectedMonth } }}
                className="block rounded-2xl p-4 focus-visible:outline focus-visible:outline-2"
                style={{
                  background: style.bg || 'var(--surface)',
                  border: '1px solid var(--border)',
                }}
              >
                <div className="flex items-center gap-3">
                  <Avatar
                    name={player.name}
                    photoURL={getPhoto(player.name)}
                    sizePx={48}
                    borderColor={style.color || 'var(--border)'}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-base">{player.name}</span>
                      {player.rank === 1 && <span>👑</span>}
                      {badges.map((b, i) => (
                        <span
                          key={i}
                          className="text-xs px-2 py-0.5 rounded-full"
                          style={{ background: 'var(--surface2)', color: 'var(--muted)' }}
                        >
                          {b.icon} {b.label}
                        </span>
                      ))}
                    </div>
                    <div className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
                      {player.total} oyun · ort {player.avg} · %{wr} · {player.wins} 🥇
                      {player.streak > 1 && (
                        <span className="ml-1 text-orange-400">🔥{player.streak}</span>
                      )}
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div
                      className="text-2xl font-bold"
                      style={{ color: style.color || 'var(--text)' }}
                    >
                      {player.avg}
                    </div>
                    <div className="text-xs" style={{ color: 'var(--muted)' }}>
                      ort/oyun
                    </div>
                  </div>
                </div>
                <div className="mt-3 h-1.5 rounded-full" style={{ background: 'var(--surface2)' }}>
                  <div
                    className="h-1.5 rounded-full"
                    style={{
                      width: `${wr}%`,
                      background: 'var(--accent)',
                      transition: 'width 0.5s',
                    }}
                  />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
