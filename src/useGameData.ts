import { useEffect, useState } from "react";
import { GameData, type RawGameData } from "./core/gameData";

/** Loads public/data/poe2-data.json once (written by `npm run data`). */
export function useGameData() {
  const [data, setData] = useState<GameData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetch("/data/poe2-data.json")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<RawGameData>;
      })
      .then((raw) => setData(new GameData(raw)))
      .catch((e) => setError(`Could not load game data (${e.message}). Run "npm run data" first.`));
  }, []);
  return { data, error };
}
