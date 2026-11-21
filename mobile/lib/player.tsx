import { createAudioPlayer, setAudioModeAsync, useAudioPlayerStatus, type AudioPlayer } from "expo-audio";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, type Track } from "./api";

type Player = {
  current: Track | null;
  playing: boolean;
  loading: boolean;
  position: number; // seconds
  duration: number; // seconds
  /** Play a list of tracks starting at `index`; `sourceId` is the album or song page it came from. */
  playQueue: (tracks: Track[], index: number, sourceId?: string) => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  isSource: (id: string) => boolean;
};

const PlayerContext = createContext<Player | null>(null);

/** One audio player for the whole app. 30-second Apple Music previews keep playing in the background and
 * show on the lock screen with play/pause and skip controls. */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const playerRef = useRef<AudioPlayer | null>(null);
  if (!playerRef.current) playerRef.current = createAudioPlayer(null, { updateInterval: 500 });
  const player = playerRef.current;
  const status = useAudioPlayerStatus(player);
  const [queue, setQueue] = useState<Track[]>([]);
  const [index, setIndex] = useState(-1);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const current = index >= 0 ? queue[index] ?? null : null;

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: "doNotMix" }).catch(() => {});
    return () => player.remove();
  }, [player]);

  const start = useCallback(
    (tracks: Track[], at: number) => {
      const track = tracks[at];
      if (!track?.preview_url) return;
      player.replace({ uri: track.preview_url });
      player.play();
      try {
        player.setActiveForLockScreen(true, {
          title: track.title,
          artist: track.artist,
          albumTitle: track.album_title ?? undefined,
          artworkUrl: track.artwork_url ?? undefined,
        });
      } catch {
        // Not available on every platform (e.g. the web version).
      }
      api.recordListen(track).catch(() => {}); // friends' activity; skipped server-side if sharing is off
    },
    [player]
  );

  const playable = (tracks: Track[]) => tracks.map((t, i) => (t.preview_url ? i : -1)).filter((i) => i >= 0);

  const value = useMemo<Player>(() => {
    const go = (step: 1 | -1) => {
      const options = playable(queue);
      const nextIndex = options.find((i) => (step === 1 ? i > index : false)) ?? (step === -1 ? [...options].reverse().find((i) => i < index) : undefined);
      if (nextIndex === undefined) {
        player.pause();
        return;
      }
      setIndex(nextIndex);
      start(queue, nextIndex);
    };
    return {
      current,
      playing: status.playing,
      loading: !!current && !status.isLoaded,
      position: status.currentTime ?? 0,
      duration: status.duration || 30,
      playQueue(tracks, at, source) {
        setQueue(tracks);
        setIndex(at);
        setSourceId(source ?? null);
        start(tracks, at);
      },
      toggle() {
        if (!current) return;
        if (status.playing) player.pause();
        else {
          if (status.didJustFinish || (status.duration && status.currentTime >= status.duration - 0.25)) player.seekTo(0);
          player.play();
        }
      },
      next: () => go(1),
      previous: () => {
        if ((status.currentTime ?? 0) > 3) player.seekTo(0);
        else go(-1);
      },
      isSource: (id) => sourceId === id || current?.item_id === id,
    };
  }, [current, index, queue, player, sourceId, start, status.currentTime, status.didJustFinish, status.duration, status.isLoaded, status.playing]);

  // When a preview ends, move on to the next playable track.
  const nextRef = useRef(value.next);
  nextRef.current = value.next;
  useEffect(() => {
    if (status.didJustFinish) nextRef.current();
  }, [status.didJustFinish]);

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer(): Player {
  const player = useContext(PlayerContext);
  if (!player) throw new Error("usePlayer must be used inside <PlayerProvider>");
  return player;
}
