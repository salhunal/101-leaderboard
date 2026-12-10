'use client';
import { useEffect, useState } from 'react';
import {
  collection,
  onSnapshot,
  addDoc,
  doc,
  updateDoc,
  orderBy,
  query,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';

export function usePlayers() {
  const [players, setPlayers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(collection(db, 'players'), orderBy('createdAt', 'asc'));
    const unsub = onSnapshot(q, (snap) => {
      setPlayers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });
    return () => unsub();
  }, []);

  async function addPlayer(name) {
    await addDoc(collection(db, 'players'), { name, createdAt: Date.now(), photoURL: null });
  }

  async function setPlayerArchived(id, archived) {
    await updateDoc(doc(db, 'players', id), { archived });
  }

  async function updatePlayerPhoto(playerId, url) {
    await updateDoc(doc(db, 'players', playerId), { photoURL: url || null });
  }

  return { players, loading, addPlayer, setPlayerArchived, updatePlayerPhoto };
}
