"use client";
import { useEffect, useState } from "react";
import { collection, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { compareGamesNewestFirst } from "@/lib/scoring";

export function useGames(seasonId = null) {
  const [games, setGames] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let q = seasonId
      ? query(collection(db, "games"), where("seasonId", "==", seasonId), orderBy("date", "desc"))
      : query(collection(db, "games"), orderBy("date", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      setGames(
        snap.docs.map((d) => ({ ...d.data(), id: d.id })).sort(compareGamesNewestFirst)
      );
      setLoading(false);
    });
    return () => unsub();
  }, [seasonId]);
  return { games, loading };
}
