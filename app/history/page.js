'use client';
import { useState } from 'react';
import { useGames } from '@/hooks/useGames';
import { useAuth } from '@/hooks/useAuth';
import { formatCreatedAt, formatDate, gamesForMonth } from '@/lib/scoring';
import MonthFilter from '@/components/MonthFilter';
import { restoreGameRevision, setGameDeleted } from '@/lib/gameRecords';
import Link from 'next/link';

const RANK_COLORS = { 1: '#f59e0b', 2: '#94a3b8', 3: '#cd7c2f', 4: '#475569', 5: '#334155' };
const REVISION_LABELS = { edit: 'Düzenlendi', delete: 'Silindi', restore: 'Geri getirildi', 'restore-version': 'Önceki sürüm geri yüklendi' };

export default function HistoryPage() {
  const { games, deletedGames, loading } = useGames();
  const { isAdmin } = useAuth();
  const [selectedMonth, setSelectedMonth] = useState('all');
  const [showDeleted, setShowDeleted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const viewingDeleted = isAdmin && showDeleted;
  const visibleGames = viewingDeleted ? deletedGames : games;
  const filteredGames = gamesForMonth(visibleGames, selectedMonth);

  async function handleChange(action, successMessage) {
    if (busy || !isAdmin) return;
    setFeedback(null);
    setBusy(true);
    try {
      await action();
      setFeedback({ text: successMessage });
    } catch (error) {
      setFeedback({ text: error.message || 'Maç güncellenemedi.', error: true });
    } finally {
      setBusy(false);
    }
  }

  if (loading)
    return (
      <p className="text-center mt-20" style={{ color: 'var(--muted)' }}>
        Yükleniyor...
      </p>
    );

  return (
    <div>
      <h1 className="text-2xl font-bold mb-5">Oyun Geçmişi</h1>
      {isAdmin && (
        <button
          type="button"
          aria-pressed={viewingDeleted}
          onClick={() => { setShowDeleted(!viewingDeleted); setSelectedMonth('all'); setFeedback(null); }}
          className="mb-3 px-3 py-2 rounded-lg text-sm"
          style={{ background: 'var(--surface2)' }}
        >
          {viewingDeleted ? 'Aktif maçları göster' : `Silinen maçlar (${deletedGames.length})`}
        </button>
      )}
      <MonthFilter games={visibleGames} selectedMonth={selectedMonth} setSelectedMonth={setSelectedMonth} />
      {feedback && (
        <p role={feedback.error ? 'alert' : 'status'} className={`mb-3 text-sm ${feedback.error ? 'text-red-300' : ''}`}>{feedback.text}</p>
      )}
      {filteredGames.length === 0 ? (
        <p className="text-center mt-10" style={{ color: 'var(--muted)' }}>
          {viewingDeleted ? 'Silinen maç yok.' : selectedMonth === 'all' ? 'Henüz oyun girilmedi.' : 'Bu ay için kayıtlı oyun yok.'}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {filteredGames.map((game) => {
            const sorted = [...game.players].sort((a, b) => a.rank - b.rank);
            const recordedAt = formatCreatedAt(game.createdAt);
            return (
              <div
                id={`mac-${game.id}`}
                key={game.id}
                className="rounded-2xl p-4"
                style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
              >
                <p className="text-sm mb-3 font-medium" style={{ color: 'var(--muted)' }}>
                  📅 {formatDate(game.date)}
                  {recordedAt && (
                    <span className="block mt-1 text-xs">Kaydedilme {recordedAt}</span>
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  {sorted.map((p) => (
                    <div
                      key={p.name}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm"
                      style={{ background: 'var(--surface2)' }}
                    >
                      <div
                        className="w-2 h-2 rounded-full"
                        style={{ background: RANK_COLORS[p.rank] || '#475569' }}
                      />
                      <span style={{ color: RANK_COLORS[p.rank] }} className="font-medium">
                        {Number(p.rank) === 5 ? 'Yedek' : `${p.rank}.`}
                      </span>
                      <span>{p.name}</span>
                    </div>
                  ))}
                </div>
                {game.note && (
                  <p className="mt-2 text-sm italic" style={{ color: 'var(--muted)' }}>
                    💬 {game.note}
                  </p>
                )}
                {isAdmin && (
                  <div className="mt-3 pt-3 space-y-3" style={{ borderTop: '1px solid var(--border)' }}>
                    <div className="flex gap-2">
                      {!viewingDeleted && (
                        <Link href={`/admin?edit=${game.id}`} className="text-xs px-3 py-1.5 rounded-lg" style={{ background: 'var(--surface2)' }}>
                          Düzenle
                        </Link>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (viewingDeleted) {
                            handleChange(() => setGameDeleted(game, false), 'Maç geri getirildi.');
                          } else if (confirm('Maç sıralamadan çıkarılacak. Silinen maçlar listesinden geri getirebilirsin. Devam edilsin mi?')) {
                            handleChange(() => setGameDeleted(game, true), 'Maç silinenler listesine taşındı.');
                          }
                        }}
                        className="text-xs px-3 py-1.5 rounded-lg"
                        style={{ background: viewingDeleted ? 'var(--surface2)' : '#450a0a', color: viewingDeleted ? 'var(--text)' : '#fca5a5' }}
                      >
                        {viewingDeleted ? 'Geri getir' : 'Sil'}
                      </button>
                    </div>
                    {game.revisions?.length > 0 && (
                      <details className="text-xs">
                        <summary className="cursor-pointer">Değişiklik geçmişi</summary>
                        <ol className="mt-2 space-y-2">
                          {game.revisions.slice().reverse().map((entry) => (
                            <li key={entry.id} className="rounded-lg p-2" style={{ background: 'var(--surface2)' }}>
                              <p>{REVISION_LABELS[entry.type]} · {formatCreatedAt(entry.at)}</p>
                              {entry.previous && (
                                <>
                                  <p className="mt-1">{formatDate(entry.previous.date)} · {entry.previous.players.slice().sort((a, b) => a.rank - b.rank).map((p) => `${p.rank}. ${p.name}`).join(', ')}</p>
                                  {entry.previous.note && <p className="mt-1 break-words">{entry.previous.note}</p>}
                                  {!viewingDeleted && (
                                    <button type="button" disabled={busy} onClick={() => {
                                      if (confirm('Bu sürüm geri yüklensin mi?')) {
                                        handleChange(() => restoreGameRevision(game, entry.id), 'Önceki sürüm geri yüklendi.');
                                      }
                                    }} className="mt-2 underline">Bu sürüme dön</button>
                                  )}
                                </>
                              )}
                            </li>
                          ))}
                        </ol>
                      </details>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
