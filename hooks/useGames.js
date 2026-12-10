"use client";
import { useEffect, useState } from "react";
import { collection, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { compareGamesNewestFirst } from "@/lib/scoring";

export function useGames(seasonId = null) {
  const [{ games, deletedGames }, setGames] = useState({ games: [], deletedGames: [] });
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let q = seasonId
      ? query(collection(db, "games"), where("seasonId", "==", seasonId), orderBy("date", "desc"))
      : query(collection(db, "games"), orderBy("date", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      const sorted = snap.docs.map((d) => ({ ...d.data(), id: d.id })).sort(compareGamesNewestFirst);
      setGames({
        games: sorted.filter((game) => !game.deletedAt),
        deletedGames: sorted.filter((game) => game.deletedAt),
      });
      setLoading(false);
    });
    return () => unsub();
  }, [seasonId]);
  return { games, deletedGames, loading };
}
