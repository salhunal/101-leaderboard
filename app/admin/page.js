'use client';
import { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { useGames } from '@/hooks/useGames';
import { usePlayers } from '@/hooks/usePlayers';
import { useSeasons } from '@/hooks/useSeasons';
import { useSettings } from '@/hooks/useSettings';
import { FIXED_POINTS, formatDate, getMonthDateRange, getMonthYearLabel, isRankedPosition, normalizePlayerName, RANKED_PLAYER_COUNT, todayISO } from '@/lib/scoring';
import { editGame } from '@/lib/gameRecords';
import { db, auth } from '@/lib/firebase';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';

const ACCENT_COLORS = [
  { label: 'İndigo', value: '#6366f1' },
  { label: 'Mor', value: '#8b5cf6' },
  { label: 'Mavi', value: '#3b82f6' },
  { label: 'Yeşil', value: '#10b981' },
  { label: 'Turuncu', value: '#f97316' },
  { label: 'Kırmızı', value: '#ef4444' },
  { label: 'Pembe', value: '#ec4899' },
];

function newMatchDate(range) {
  const today = todayISO();
  return range && (today < range.min || today > range.max) ? '' : today;
}

function AdminContent({ editId, monthRange }) {
  const { isAdmin, loading: authLoading } = useAuth();
  const { games } = useGames();
  const { players, loading: playersLoading, addPlayer, setPlayerArchived, updatePlayerPhoto } = usePlayers();
  const { seasons, addSeason } = useSeasons();
  const { settings, saveSettings } = useSettings();
  const router = useRouter();

  const [tab, setTab] = useState('game');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [newPlayerName, setNewPlayerName] = useState('');
  const [addingPlayer, setAddingPlayer] = useState(false);
  const [archivingPlayer, setArchivingPlayer] = useState(null);
  const [newSeasonName, setNewSeasonName] = useState('');
  const [appName, setAppName] = useState('');
  const [accentColor, setAccentColor] = useState('#6366f1');
  const [sitePassword, setSitePassword] = useState('');
  const [photoURLs, setPhotoURLs] = useState({});

  const [date, setDate] = useState(() => newMatchDate(monthRange));
  const [selectedSeason, setSelectedSeason] = useState('');
  const [editSnapshot, setEditSnapshot] = useState(null);
  const [preview, setPreview] = useState(null);
  const [rankOrder, setRankOrder] = useState([]); // index = sıra-1, value = oyuncu adı
  const [note, setNote] = useState('');
  const selectablePlayers = editId
    ? players
    : players.filter((player) => !player.archived || rankOrder.includes(player.name));

  useEffect(() => {
    setAppName(settings.appName || '101 Leaderboard');
    setAccentColor(settings.accentColor || '#6366f1');
    setSitePassword(settings.sitePassword || '');
  }, [settings]);

  useEffect(() => {
    if (!editId || editSnapshot) return;
    const game = games.find((g) => g.id === editId);
    if (!game) return;

    const ordered = game.players
      .filter((player) => isRankedPosition(player.rank))
      .sort((a, b) => a.rank - b.rank);
    setDate(game.date);
    setNote(game.note || '');
    setSelectedSeason(game.seasonId || '');
    const order = ordered.map((player) => player.name);
    setEditSnapshot({ order, players: ordered, revision: game.revision ?? 0 });
    setRankOrder(order);
  }, [editId, games, editSnapshot]);

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  }

  async function handleLogin(e) {
    e.preventDefault();
    setAuthError('');
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch {
      setAuthError('Email veya şifre hatalı.');
    }
  }

  function prepareSave() {
    const originalOrder = editSnapshot?.order;
    if (saving || (editId && !originalOrder)) return;
    if (!date) {
      showToast('Maç tarihini seçmelisin!');
      return;
    }
    if (monthRange && (date < monthRange.min || date > monthRange.max)) {
      showToast(`Tarihi ${getMonthYearLabel(monthRange.min)} içinden seçmelisin.`);
      return;
    }
    const orderChanged = !originalOrder ||
      rankOrder.length !== originalOrder.length ||
      rankOrder.some((name, index) => name !== originalOrder[index]);
    const expectedCount = originalOrder?.length >= 2 && originalOrder.length < RANKED_PLAYER_COUNT
      ? originalOrder.length
      : RANKED_PLAYER_COUNT;
    if (orderChanged && (
      (rankOrder.length !== expectedCount && rankOrder.length !== RANKED_PLAYER_COUNT) ||
      new Set(rankOrder).size !== rankOrder.length
    )) {
      showToast(`Sıralamaya ${expectedCount === RANKED_PLAYER_COUNT ? expectedCount : `${expectedCount} veya ${RANKED_PLAYER_COUNT}`} farklı oyuncu seçmelisin.`);
      return;
    }
    if (!editId && rankOrder.some(
      (name) => !players.some((player) => player.name === name && !player.archived)
    )) {
      showToast('Oyuncu listesi değişti. Seçimini kontrol et.');
      return;
    }
    const gamePlayers = rankOrder.map((name, i) => ({ name, rank: i + 1 }));
    setPreview({
      players: orderChanged ? gamePlayers : editSnapshot.players,
      fields: { date, ...(orderChanged && { players: gamePlayers }), note, seasonId: selectedSeason || null },
    });
  }

  async function handleSave() {
    if (saving || !preview) return;
    setSaving(true);
    try {
      if (editId) {
        await editGame(editId, editSnapshot.revision, preview.fields);
        showToast('Oyun güncellendi ✓');
        router.push('/history');
      } else {
        await addDoc(collection(db, 'games'), {
          ...preview.fields,
          createdAt: serverTimestamp(),
        });
        showToast('Oyun eklendi ✓');
        setDate(newMatchDate(monthRange));
        setRankOrder([]);
        setNote('');
      }
      setPreview(null);
    } catch (err) {
      showToast('Hata: ' + err.message);
    }
    setSaving(false);
  }

  async function handleAddPlayer(e) {
    e.preventDefault();
    const name = newPlayerName.trim();
    if (!name || addingPlayer || playersLoading) return;
    if (players.some((player) => normalizePlayerName(player.name) === normalizePlayerName(name))) {
      showToast('Bu isimle kayıtlı bir oyuncu var.');
      return;
    }
    setAddingPlayer(true);
    try {
      await addPlayer(name);
      setNewPlayerName('');
      showToast('Oyuncu eklendi ✓');
    } catch {
      showToast('Oyuncu eklenemedi.');
    } finally {
      setAddingPlayer(false);
    }
  }

  async function handlePlayerArchive(player) {
    if (archivingPlayer) return;
    const archived = !player.archived;
    setArchivingPlayer(player.id);
    try {
      await setPlayerArchived(player.id, archived);
      showToast(archived ? 'Oyuncu pasife alındı.' : 'Oyuncu tekrar aktif.');
    } catch {
      showToast('Oyuncu durumu güncellenemedi.');
    } finally {
      setArchivingPlayer(null);
    }
  }

  async function handlePhotoSave(player) {
    const url = photoURLs[player.id] ?? player.photoURL ?? '';
    await updatePlayerPhoto(player.id, url);
    showToast(`${player.name} fotoğrafı güncellendi ✓`);
  }

  async function handleSaveSettings() {
    await saveSettings({ appName, accentColor, sitePassword });
    document.documentElement.style.setProperty('--accent', accentColor);
    showToast('Ayarlar kaydedildi ✓');
  }

  if (authLoading)
    return (
      <p className="text-center mt-20" style={{ color: 'var(--muted)' }}>
        Yükleniyor...
      </p>
    );

  if (!isAdmin) {
    return (
      <div>
        <h1 className="text-2xl font-bold mb-6">Admin Girişi</h1>
        <form onSubmit={handleLogin} className="flex flex-col gap-4">
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-4 py-3 rounded-xl text-sm"
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              color: 'var(--text)',
            }}
          />
          <input
            type="password"
            placeholder="Şifre"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-4 py-3 rounded-xl text-sm"
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              color: 'var(--text)',
            }}
          />
          {authError && (
            <p className="text-sm" style={{ color: '#fca5a5' }}>
              {authError}
            </p>
          )}
          <button
            type="submit"
            className="w-full py-3 rounded-xl font-semibold"
            style={{ background: 'var(--accent)', color: '#fff' }}
          >
            Giriş Yap
          </button>
        </form>
      </div>
    );
  }

  const tabs = [
    { id: 'game', label: 'Oyun' },
    { id: 'players', label: 'Oyuncular' },
    { id: 'seasons', label: 'Sezonlar' },
    { id: 'settings', label: 'Ayarlar' },
  ];

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold">Admin</h1>
        <button
          onClick={() => signOut(auth)}
          className="text-xs px-3 py-1.5 rounded-lg"
          style={{ background: 'var(--surface2)', color: 'var(--muted)' }}
        >
          Çıkış
        </button>
      </div>

      <div className="flex gap-2 mb-5 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className="px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap"
            style={{
              background: tab === t.id ? 'var(--accent)' : 'var(--surface)',
              color: tab === t.id ? '#fff' : 'var(--muted)',
              border: '1px solid var(--border)',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'game' && (
        <div
          className="rounded-2xl p-5"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
        >
          <p className="text-sm mb-4 font-medium" style={{ color: 'var(--muted)' }}>
            {editId ? 'Oyunu Düzenle' : 'Yeni Oyun'}
          </p>
          <div className="mb-4">
            <label htmlFor="match-date" className="text-xs block mb-2" style={{ color: 'var(--muted)' }}>
              Maç Tarihi
            </label>
            <input
              id="match-date"
              type="date"
              value={date}
              min={monthRange?.min}
              max={monthRange?.max}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-4 py-3 rounded-xl text-sm"
              style={{
                background: 'var(--surface2)',
                border: '1px solid var(--border)',
                color: 'var(--text)',
              }}
            />
            {monthRange && <p className="mt-1 text-xs" style={{ color: 'var(--muted)' }}>{getMonthYearLabel(monthRange.min)} sıralamasına maç ekliyorsun.</p>}
          </div>
          {seasons.length > 0 && (
            <div className="mb-4">
              <label className="text-xs block mb-2" style={{ color: 'var(--muted)' }}>
                Sezon
              </label>
              <select
                value={selectedSeason}
                onChange={(e) => setSelectedSeason(e.target.value)}
                className="w-full px-4 py-3 rounded-xl text-sm"
                style={{
                  background: 'var(--surface2)',
                  border: '1px solid var(--border)',
                  color: 'var(--text)',
                }}
              >
                <option value="">Sezon yok</option>
                {seasons.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="mb-4">
            <label className="text-xs block mb-2" style={{ color: 'var(--muted)' }}>
              Oynayan Oyuncular ({rankOrder.length}/{RANKED_PLAYER_COUNT})
            </label>
            <div className="flex flex-wrap gap-2 mb-4">
              {selectablePlayers.map((player) => {
                const isSelected = rankOrder.includes(player.name);
                const canSelect = isSelected || rankOrder.length < RANKED_PLAYER_COUNT;
                return (
                  <button
                    key={player.id}
                    aria-pressed={isSelected}
                    disabled={!canSelect}
                    onClick={() => {
                      setRankOrder((prev) => {
                        if (prev.includes(player.name)) return prev.filter((n) => n !== player.name);
                        return prev.length < RANKED_PLAYER_COUNT ? [...prev, player.name] : prev;
                      });
                    }}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm"
                    style={{
                      background: isSelected ? 'var(--accent)' : 'var(--surface2)',
                      color: isSelected ? '#fff' : 'var(--muted)',
                      border: '1px solid var(--border)',
                      opacity: canSelect ? 1 : 0.5,
                    }}
                  >
                    {player.photoURL ? (
                      <img src={player.photoURL} className="w-5 h-5 rounded-full object-cover" />
                    ) : (
                      <div
                        className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold"
                        style={{ background: 'rgba(255,255,255,0.2)' }}
                      >
                        {player.name[0]}
                      </div>
                    )}
                    {player.name}{player.archived ? ' (pasif)' : ''}
                  </button>
                );
              })}
            </div>
            {rankOrder.length > 0 && (
              <>
                <label className="text-xs block mb-2" style={{ color: 'var(--muted)' }}>
                  Sıralamayı Ayarla — Kartlara tıkla
                </label>
                <p className="text-xs mb-3" style={{ color: 'var(--muted)' }}>
                  Üste tıkla → yukarı git, alta tıkla → aşağı git
                </p>
                <div className="flex flex-col gap-2">
                  {rankOrder.map((name, i) => {
                    const player = players.find((p) => p.name === name);
                    const rankColors = ['#f59e0b', '#94a3b8', '#cd7c2f', '#475569', '#334155'];
                    const medals = ['🥇', '🥈', '🥉', '4.', '5.'];
                    return (
                      <div
                        key={name}
                        className="flex items-center gap-3 p-3 rounded-xl"
                        style={{
                          background: 'var(--surface2)',
                          border: `2px solid ${rankColors[i] || 'var(--border)'}`,
                        }}
                      >
                        <span className="text-xl w-8 text-center">{medals[i] || `${i + 1}.`}</span>
                        {player?.photoURL ? (
                          <img
                            src={player.photoURL}
                            className="w-9 h-9 rounded-full object-cover"
                          />
                        ) : (
                          <div
                            className="w-9 h-9 rounded-full flex items-center justify-center font-bold"
                            style={{ background: 'var(--surface)', color: rankColors[i] }}
                          >
                            {name[0]}
                          </div>
                        )}
                        <span className="flex-1 font-semibold">{name}</span>
                        <div className="flex flex-col gap-1">
                          <button
                            onClick={() => {
                              if (i === 0) return;
                              const newOrder = [...rankOrder];
                              [newOrder[i - 1], newOrder[i]] = [newOrder[i], newOrder[i - 1]];
                              setRankOrder(newOrder);
                            }}
                            disabled={i === 0}
                            className="w-8 h-7 rounded-lg flex items-center justify-center text-sm"
                            style={{
                              background: i === 0 ? 'var(--surface)' : 'var(--accent)',
                              color: '#fff',
                              opacity: i === 0 ? 0.3 : 1,
                            }}
                          >
                            ▲
                          </button>
                          <button
                            onClick={() => {
                              if (i === rankOrder.length - 1) return;
                              const newOrder = [...rankOrder];
                              [newOrder[i + 1], newOrder[i]] = [newOrder[i], newOrder[i + 1]];
                              setRankOrder(newOrder);
                            }}
                            disabled={i === rankOrder.length - 1}
                            className="w-8 h-7 rounded-lg flex items-center justify-center text-sm"
                            style={{
                              background:
                                i === rankOrder.length - 1 ? 'var(--surface)' : 'var(--surface2)',
                              color: 'var(--muted)',
                              opacity: i === rankOrder.length - 1 ? 0.3 : 1,
                              border: '1px solid var(--border)',
                            }}
                          >
                            ▼
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
          <div className="mb-4">
            <label className="text-xs block mb-2" style={{ color: 'var(--muted)' }}>
              Not (opsiyonel)
            </label>
            <input
              type="text"
              placeholder="Bu oyun hakkında bir şey yaz..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-4 py-3 rounded-xl text-sm"
              style={{
                background: 'var(--surface2)',
                border: '1px solid var(--border)',
                color: 'var(--text)',
              }}
            />
          </div>
          {preview ? (
            <section aria-labelledby="match-preview-title" className="p-4 rounded-xl" style={{ background: 'var(--surface2)' }}>
              <h2 id="match-preview-title" className="font-semibold mb-2">Maç önizlemesi</h2>
              <p className="text-sm">{formatDate(preview.fields.date)} · {getMonthYearLabel(preview.fields.date)} sıralamasına eklenecek</p>
              <ul className="my-3 space-y-1 text-sm">
                {preview.players.map(({ name, rank }, index) => (
                  <li key={index} className="flex justify-between gap-2">
                    <span>{rank}. {name}</span><span>{FIXED_POINTS[rank]} puan</span>
                  </li>
                ))}
              </ul>
              {preview.fields.note && <p className="text-sm mb-3 break-words">{preview.fields.note}</p>}
              <div className="flex gap-2">
                <button type="button" disabled={saving} onClick={() => setPreview(null)} className="px-3 py-2 rounded-lg text-sm" style={{ background: 'var(--surface)' }}>Düzenle</button>
                <button type="button" disabled={saving} onClick={handleSave} className="flex-1 px-3 py-2 rounded-lg text-sm font-semibold" style={{ background: 'var(--accent)', color: '#fff' }}>
                  {saving ? 'Kaydediliyor...' : editId ? 'Güncellemeyi onayla' : 'Maçı kaydet'}
                </button>
              </div>
            </section>
          ) : (
            <button
              onClick={prepareSave}
              disabled={Boolean(editId && !editSnapshot)}
              className="w-full py-3 rounded-xl font-semibold"
              style={{ background: 'var(--accent)', color: '#fff' }}
            >
              Maçı önizle
            </button>
          )}
          {editId && (
            <button
              onClick={() => router.push('/history')}
              className="w-full py-3 rounded-xl text-sm mt-2"
              style={{ background: 'var(--surface2)', color: 'var(--muted)' }}
            >
              İptal
            </button>
          )}
        </div>
      )}

      {tab === 'players' && (
        <div
          className="rounded-2xl p-5"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
        >
          <p className="text-sm mb-4 font-medium" style={{ color: 'var(--muted)' }}>
            Oyuncular & Fotoğraflar
          </p>
          <div className="flex flex-col gap-3 mb-5">
            {players.map((p) => (
              <div key={p.id} className="rounded-xl p-3" style={{ background: 'var(--surface2)' }}>
                <div className="flex items-center gap-3 mb-2">
                  {p.photoURL ? (
                    <img
                      src={p.photoURL}
                      className="w-10 h-10 rounded-full object-cover flex-shrink-0"
                      style={{ border: '2px solid var(--accent)' }}
                    />
                  ) : (
                    <div
                      className="w-10 h-10 rounded-full flex items-center justify-center text-lg font-bold flex-shrink-0"
                      style={{ background: 'var(--surface)', border: '2px dashed var(--border)' }}
                    >
                      {p.name[0]}
                    </div>
                  )}
                  <p className="font-medium flex-1">{p.name}{p.archived ? ' (pasif)' : ''}</p>
                  <button
                    onClick={() => handlePlayerArchive(p)}
                    disabled={archivingPlayer !== null}
                    className="text-xs px-2 py-1 rounded-lg"
                    style={{ background: 'var(--surface)', color: 'var(--text)' }}
                  >
                    {p.archived ? 'Aktif et' : 'Pasife al'}
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    type="url"
                    placeholder="Fotoğraf URL yapıştır..."
                    defaultValue={p.photoURL || ''}
                    onChange={(e) => setPhotoURLs((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    className="flex-1 px-3 py-2 rounded-lg text-xs"
                    style={{
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                      color: 'var(--text)',
                    }}
                  />
                  <button
                    onClick={() => handlePhotoSave(p)}
                    className="px-3 py-2 rounded-lg text-xs font-medium flex-shrink-0"
                    style={{ background: 'var(--accent)', color: '#fff' }}
                  >
                    Kaydet
                  </button>
                </div>
              </div>
            ))}
          </div>
          <form onSubmit={handleAddPlayer} className="flex gap-2">
            <input
              type="text"
              placeholder="Yeni oyuncu adı"
              value={newPlayerName}
              onChange={(e) => setNewPlayerName(e.target.value)}
              className="flex-1 px-4 py-3 rounded-xl text-sm"
              style={{
                background: 'var(--surface2)',
                border: '1px solid var(--border)',
                color: 'var(--text)',
              }}
            />
            <button
              type="submit"
              disabled={addingPlayer || playersLoading}
              className="px-5 py-3 rounded-xl font-semibold text-sm"
              style={{ background: 'var(--accent)', color: '#fff' }}
            >
              Ekle
            </button>
          </form>
        </div>
      )}

      {tab === 'seasons' && (
        <div
          className="rounded-2xl p-5"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
        >
          <p className="text-sm mb-4 font-medium" style={{ color: 'var(--muted)' }}>
            Sezonlar
          </p>
          <div className="flex flex-col gap-2 mb-5">
            {seasons.length === 0 && (
              <p className="text-sm" style={{ color: 'var(--muted)' }}>
                Henüz sezon yok.
              </p>
            )}
            {seasons.map((s) => (
              <div
                key={s.id}
                className="px-4 py-3 rounded-xl"
                style={{ background: 'var(--surface2)' }}
              >
                <span className="font-medium">{s.name}</span>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Sezon adı (ör: Ocak 2026)"
              value={newSeasonName}
              onChange={(e) => setNewSeasonName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newSeasonName.trim()) {
                  addSeason(newSeasonName.trim());
                  setNewSeasonName('');
                  showToast('Sezon eklendi ✓');
                }
              }}
              className="flex-1 px-4 py-3 rounded-xl text-sm"
              style={{
                background: 'var(--surface2)',
                border: '1px solid var(--border)',
                color: 'var(--text)',
              }}
            />
            <button
              onClick={() => {
                if (newSeasonName.trim()) {
                  addSeason(newSeasonName.trim());
                  setNewSeasonName('');
                  showToast('Sezon eklendi ✓');
                }
              }}
              className="px-5 py-3 rounded-xl font-semibold text-sm"
              style={{ background: 'var(--accent)', color: '#fff' }}
            >
              Ekle
            </button>
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <div
          className="rounded-2xl p-5"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
        >
          <p className="text-sm mb-4 font-medium" style={{ color: 'var(--muted)' }}>
            Uygulama Ayarları
          </p>
          <div className="mb-4">
            <label className="text-xs block mb-2" style={{ color: 'var(--muted)' }}>
              Uygulama Adı
            </label>
            <input
              type="text"
              value={appName}
              onChange={(e) => setAppName(e.target.value)}
              className="w-full px-4 py-3 rounded-xl text-sm"
              style={{
                background: 'var(--surface2)',
                border: '1px solid var(--border)',
                color: 'var(--text)',
              }}
            />
          </div>
          <div className="mb-4">
            <label className="text-xs block mb-2" style={{ color: 'var(--muted)' }}>
              Site Giriş Şifresi
            </label>
            <input
              type="text"
              placeholder="Boş bırakırsan şifre sorulmaz"
              value={sitePassword}
              onChange={(e) => setSitePassword(e.target.value)}
              className="w-full px-4 py-3 rounded-xl text-sm"
              style={{
                background: 'var(--surface2)',
                border: '1px solid var(--border)',
                color: 'var(--text)',
              }}
            />
            <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
              Arkadaşların bu şifreyle siteye girecek
            </p>
          </div>
          <div className="mb-5">
            <label className="text-xs block mb-3" style={{ color: 'var(--muted)' }}>
              Tema Rengi
            </label>
            <div className="flex flex-wrap gap-3">
              {ACCENT_COLORS.map((c) => (
                <button
                  key={c.value}
                  onClick={() => setAccentColor(c.value)}
                  className="w-10 h-10 rounded-full flex items-center justify-center"
                  style={{
                    background: c.value,
                    border: accentColor === c.value ? '3px solid #fff' : '3px solid transparent',
                  }}
                >
                  {accentColor === c.value && (
                    <span className="text-white text-sm font-bold">✓</span>
                  )}
                </button>
              ))}
            </div>
          </div>
          <button
            onClick={handleSaveSettings}
            className="w-full py-3 rounded-xl font-semibold"
            style={{ background: 'var(--accent)', color: '#fff' }}
          >
            Kaydet
          </button>
        </div>
      )}

      {toast && (
        <div
          className="fixed bottom-24 left-1/2 -translate-x-1/2 px-5 py-2.5 rounded-full text-sm font-medium z-50"
          style={{ background: 'var(--accent)', color: '#fff' }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}

function AdminRoute() {
  const search = useSearchParams();
  const editId = search.get('edit');
  const monthRange = editId ? null : getMonthDateRange(search.get('ay'));
  return <AdminContent key={editId ? `edit:${editId}` : `new:${monthRange?.min ?? ''}`} editId={editId} monthRange={monthRange} />;
}

export default function AdminPage() {
  return (
    <Suspense>
      <AdminRoute />
    </Suspense>
  );
}
