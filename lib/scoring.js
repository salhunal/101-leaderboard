export const FIXED_POINTS = { 1: 3, 2: 2, 3: 1, 4: 0 };
export const RANKED_PLAYER_COUNT = Object.keys(FIXED_POINTS).length;

export function isRankedPosition(rank) {
  return (typeof rank === 'number' || typeof rank === 'string') && Object.hasOwn(FIXED_POINTS, rank);
}

export function normalizePlayerName(name) {
  return name.normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('tr-TR');
}

export function matchPlayerNames(players) {
  const exactNames = new Set(players);
  const normalizedNames = new Map();
  exactNames.forEach((name) => {
    const key = normalizePlayerName(name);
    normalizedNames.set(key, normalizedNames.has(key) ? null : name);
  });
  return (name) => exactNames.has(name) ? name : normalizedNames.get(normalizePlayerName(name));
}

export function rankedPlayers(game, matchName) {
  const ranked = new Map();
  for (const player of game.players) {
    if (typeof player.name !== 'string' || !isRankedPosition(player.rank)) continue;
    const name = matchName(player.name);
    if (name == null || (ranked.has(name) && name !== player.name)) continue;
    ranked.set(name, { name, rank: Number(player.rank) });
  }
  return [...ranked.values()];
}

export function calcScores(players, games) {
  const scores = Object.create(null);
  const matchName = matchPlayerNames(players);
  players.forEach((p) => {
    scores[p] = { pts: 0, wins: 0, lasts: 0, total: 0, recentRanks: [], streak: 0, maxStreak: 0 };
  });
  const sorted = [...games].sort((a, b) => compareGamesNewestFirst(b, a));
  sorted.forEach((game) => {
    rankedPlayers(game, matchName).forEach((p) => {
      scores[p.name].pts += FIXED_POINTS[p.rank];
      scores[p.name].total += 1;
      scores[p.name].recentRanks.push(p.rank);
      if (p.rank === 1) {
        scores[p.name].wins += 1;
        scores[p.name].streak += 1;
        scores[p.name].maxStreak = Math.max(scores[p.name].maxStreak, scores[p.name].streak);
      } else {
        scores[p.name].streak = 0;
      }
      if (p.rank === 4) scores[p.name].lasts += 1;
    });
  });
  return scores;
}

export function sortedLeaderboard(players, games, minGames = 1) {
  const scores = calcScores(players, games);
  return players
    .slice()
    .filter((name) => scores[name].total >= minGames)
    .sort((a, b) => {
      const avgA = scores[a].total > 0 ? scores[a].pts / scores[a].total : 0;
      const avgB = scores[b].total > 0 ? scores[b].pts / scores[b].total : 0;
      return avgB - avgA;
    })
    .map((name, i) => ({
      name,
      rank: i + 1,
      ...scores[name],
      avg:
        scores[name].total > 0 ? Math.round((scores[name].pts / scores[name].total) * 10) / 10 : 0,
    }));
}

export function getMonthlyLastPlace(scores) {
  const players = Object.entries(scores)
    .filter(([, score]) => score.total > 0)
    .map(([name, score]) => ({ name, pts: score.pts, total: score.total, lasts: score.lasts }));
  if (players.length === 0) return { last: [], equalAverage: [], roundedAverageTies: [] };

  const compareAverage = (a, b) => a.pts * b.total - b.pts * a.total;
  const compareLastRate = (a, b) => b.lasts * a.total - a.lasts * b.total;
  const roundedAverage = (player) => Math.round((player.pts / player.total) * 10);
  const lowest = players.reduce((a, b) => compareAverage(a, b) <= 0 ? a : b);
  const equalAverage = players.filter((player) => compareAverage(player, lowest) === 0);
  const highestLastRate = equalAverage.reduce((a, b) => compareLastRate(a, b) <= 0 ? a : b);
  const last = equalAverage.filter((player) => compareLastRate(player, highestLastRate) === 0);
  const roundedAverageTies = players.filter((player) =>
    compareAverage(player, lowest) > 0 && roundedAverage(player) === roundedAverage(lowest)
  );
  return { last, equalAverage, roundedAverageTies };
}

export function calcBadges(name, scores) {
  const st = scores[name];
  if (!st) return [];
  const badges = [];
  const wr = st.total > 0 ? st.wins / st.total : 0;
  if (wr >= 0.5 && st.total >= 3) badges.push({ icon: '👑', label: 'Kral' });
  if (st.streak >= 3) badges.push({ icon: '🔥', label: `${st.streak} seri` });
  if (st.maxStreak >= 5) badges.push({ icon: '⚡', label: 'Efsane' });
  if (st.lasts >= 3 && st.lasts > st.wins) badges.push({ icon: '💀', label: 'Çuvallayan' });
  if (st.total >= 10) badges.push({ icon: '🎖️', label: 'Veteran' });
  const hasHigherAverage = Object.values(scores).some(
    (other) => other.total > 0 && other.pts * st.total > st.pts * other.total
  );
  if (st.total > 0 && !hasHigherAverage) badges.push({ icon: '🏆', label: 'Lider' });
  return badges;
}

export function head2head(p1, p2, games, playerNames = [p1, p2]) {
  let p1wins = 0,
    p2wins = 0,
    draws = 0;
  const matchName = matchPlayerNames(playerNames);
  const sharedGames = [];
  games.forEach((game) => {
    const ranks = rankedPlayers(game, matchName);
    const r1 = ranks.find((p) => p.name === p1)?.rank;
    const r2 = ranks.find((p) => p.name === p2)?.rank;
    if (!r1 || !r2) return;
    sharedGames.push({ id: game.id, date: game.date, r1, r2 });
    if (r1 < r2) p1wins++;
    else if (r2 < r1) p2wins++;
    else draws++;
  });
  return { p1wins, p2wins, draws, total: sharedGames.length, sharedGames };
}

export function formatDate(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-');
  return `${d}.${m}.${y}`;
}

const ISTANBUL_TIME_ZONE = 'Europe/Istanbul';
const istanbulDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: ISTANBUL_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const istanbulDateTime = new Intl.DateTimeFormat('tr-TR', {
  timeZone: ISTANBUL_TIME_ZONE,
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function todayISO(now = new Date()) {
  return istanbulDate.format(now);
}

export function getMonthDateRange(month) {
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month ?? '')) return null;
  const [year, monthNumber] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return { min: `${month}-01`, max: `${month}-${lastDay}` };
}

function createdAtMillis(timestamp) {
  if (Number.isFinite(timestamp)) return timestamp;
  if (!Number.isFinite(timestamp?.seconds)) return null;
  return timestamp.seconds * 1000 + (timestamp.nanoseconds ?? 0) / 1e6;
}

export function compareGamesNewestFirst(a, b) {
  const byDate = b.date.localeCompare(a.date);
  if (byDate) return byDate;

  const aTime = createdAtMillis(a.createdAt) ?? -Infinity;
  const bTime = createdAtMillis(b.createdAt) ?? -Infinity;
  if (aTime !== bTime) return bTime - aTime;
  return (b.id ?? '').localeCompare(a.id ?? '');
}

export function formatCreatedAt(timestamp) {
  const millis = createdAtMillis(timestamp);
  if (millis === null) return '';
  const date = new Date(millis);
  return Number.isNaN(date.getTime()) ? '' : istanbulDateTime.format(date);
}

export function getMonthYearLabel(date) {
  const [y, m] = date.split('-');
  const monthNames = [
    'Ocak',
    'Şubat',
    'Mart',
    'Nisan',
    'Mayıs',
    'Haziran',
    'Temmuz',
    'Ağustos',
    'Eylül',
    'Ekim',
    'Kasım',
    'Aralık',
  ];
  return `${monthNames[parseInt(m) - 1]} ${y}`;
}

export function gamesForMonth(games, month) {
  return month === 'all' ? games : games.filter((game) => game.date.startsWith(month));
}
