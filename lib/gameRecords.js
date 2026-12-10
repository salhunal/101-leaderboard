import { doc, runTransaction, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';

const MAX_GAME_REVISIONS = 20;

function gameFields(game) {
  return {
    date: game.date,
    players: game.players,
    note: game.note ?? '',
    seasonId: game.seasonId ?? null,
  };
}

async function changeGame(gameId, expectedRevision, type, getFields) {
  const ref = doc(db, 'games', gameId);
  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('Maç kaydı bulunamadı.');

    const game = snapshot.data();
    const revision = game.revision ?? 0;
    if (revision !== expectedRevision) {
      throw new Error('Maç bu sırada güncellendi. Geçmişten yeniden açıp tekrar dene.');
    }

    const now = Timestamp.now();
    const fields = getFields(game, now);
    if (fields === null) return;
    const entry = { id: revision + 1, type, at: now };
    if (type === 'edit' || type === 'restore-version') entry.previous = gameFields(game);

    transaction.update(ref, {
      ...fields,
      revision: entry.id,
      revisions: [...(game.revisions ?? []), entry].slice(-MAX_GAME_REVISIONS),
    });
  });
}

export function editGame(id, revision, fields) {
  return changeGame(id, revision, 'edit', (game) => {
    if (game.deletedAt) throw new Error('Silinen maç düzenlenemez.');
    const current = gameFields(game);
    const changed = Object.keys(fields).some(
      (key) => JSON.stringify(fields[key]) !== JSON.stringify(current[key])
    );
    return changed ? fields : null;
  });
}

export function setGameDeleted(game, deleted) {
  return changeGame(game.id, game.revision ?? 0, deleted ? 'delete' : 'restore', (current, now) =>
    Boolean(current.deletedAt) === deleted ? null : { deletedAt: deleted ? now : null }
  );
}

export function restoreGameRevision(game, versionId) {
  return changeGame(game.id, game.revision ?? 0, 'restore-version', (current) => {
    if (current.deletedAt) throw new Error('Önce maçı geri getir.');
    const version = (current.revisions ?? []).find((entry) => entry.id === versionId);
    if (!version?.previous) throw new Error('Bu sürüm artık bulunamıyor.');
    return version.previous;
  });
}
