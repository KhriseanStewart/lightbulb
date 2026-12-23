"use client";
import { useBrand } from "./brand";

import type HlsPlayer from "hls.js";
import { Cast, PictureInPicture2, ArrowLeftIcon, CheckIcon, MaximizeIcon, MinimizeIcon, PauseIcon, PlayIcon, RotateCcwIcon, RotateCwIcon, SettingsIcon, SkipForwardIcon, Volume2Icon, VolumeXIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { type KeyboardEvent, type PointerEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { type Movie, imageUrl, titlePath } from "@/lib/movies";
import { type PlayInfo, type StreamMode, type StreamStart, type VideoRef, watchApi, watchPath } from "@/lib/watch";
import { api, messageOf } from "./api";
import { cameFromApp } from "./play-link";

type Mode = "direct" | StreamMode;
type Choice = { audio: number; /** 0 is the original. */ height: number };
type Cue = { start: number; end: number; text: string };
/** What is loaded right now. `offset` is where the stream begins in the video. */
type Loaded = { mode: Mode; offset: number; stream: string | null };

const SUBTITLES_KEY = "subtitles";
const VOLUME_KEY = "volume";
const remember = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch { /* A preference is a convenience, so carry on without it. */ }
};
const recall = (key: string) => {
  try { return localStorage.getItem(key); } catch { return null; }
};

const clock = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds));
  const [hours, minutes, rest] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60];
  return `${hours ? `${hours}:${String(minutes).padStart(2, "0")}` : minutes}:${String(rest).padStart(2, "0")}`;
};

function parseSubtitles(vtt: string): Cue[] {
  const seconds = (time: string) => time.split(":").reduce((total, part) => total * 60 + Number(part), 0);
  const decoder = document.createElement("textarea");
  return vtt.replace(/\r/g, "").split(/\n{2,}/).flatMap((block) => {
    const lines = block.split("\n");
    const at = lines.findIndex((line) => line.includes("-->"));
    const times = at >= 0 && /([\d:.]+)\s*-->\s*([\d:.]+)/.exec(lines[at]);
    if (!times) return [];
    decoder.innerHTML = lines.slice(at + 1).join("\n").replace(/<[^>]*>/g, "");
    const text = decoder.value.trim();
    return text ? [{ start: seconds(times[1]), end: seconds(times[2]), text }] : [];
  });
}

function canPlay(type: string | null, streamed: boolean) {
  if (!type) return false;
  const source = (window as { ManagedMediaSource?: typeof MediaSource }).ManagedMediaSource ?? window.MediaSource;
  if (streamed && source) return source.isTypeSupported(type);
  return document.createElement("video").canPlayType(type) !== "";
}

/** The whole-window video player. */
export function Player({ movie, first }: { movie: Movie; first: VideoRef }) {
  const { name: platformName } = useBrand();
  const router = useRouter();
  const [part, setPart] = useState({ season: first.season, episode: first.episode });
  const [info, setInfo] = useState<PlayInfo | null>(null);
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState(true);
  const [paused, setPaused] = useState(true);
  const [position, setPosition] = useState(0);
  const [ahead, setAhead] = useState(0);
  const [choice, setChoice] = useState<Choice>({ audio: 0, height: 0 });
  const [speed, setSpeed] = useState(1);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [subtitle, setSubtitle] = useState<string | null>(null);
  const [cues, setCues] = useState<Cue[]>([]);
  const [subtitleNote, setSubtitleNote] = useState("");
  const [menu, setMenu] = useState(false);
  const [active, setActive] = useState(true);
  const [full, setFull] = useState(false);

  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const hls = useRef<HlsPlayer | null>(null);
  const loaded = useRef<Loaded | null>(null);
  /** Goes up with every load, so answers to older ones are ignored. */
  const turn = useRef(0);
  const target = useRef<number | null>(null);
  const seekTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const retries = useRef<number[]>([]);
  const played = useRef(false);
  /** The latest position, kept here because the video is already gone when the player closes. */
  const last = useRef(0);
  const settings = useRef({ choice, speed });
  settings.current = { choice, speed };

  const base = watchApi(movie);
  const query = `season=${part.season}&episode=${part.episode}`;
  const now = useCallback(() => target.current ?? (loaded.current && video.current ? loaded.current.offset + video.current.currentTime : 0), []);

  const unload = useCallback(() => {
    hls.current?.destroy();
    hls.current = null;
    const stream = loaded.current?.stream;
    loaded.current = null;
    if (stream) fetch(`/api/watch/streams/${stream}`, { method: "DELETE", keepalive: true }).catch(() => {});
  }, []);

  const save = useCallback((leaving = false) => {
    if (!info || !played.current) return;
    const body = JSON.stringify({ ...part, position: last.current, duration: info.duration, active: !leaving && !video.current?.paused, quality: settings.current.choice.height || video.current?.videoHeight, stream: loaded.current?.stream });
    fetch(`${base}/progress`, { method: "PUT", headers: { "Content-Type": "application/json" }, body, keepalive: leaving }).catch(() => {});
  }, [base, info, part]);

  /** Loads the video from a moment on, trying the lightest way first. */
  const load = useCallback(async (at: number, wanted: Choice, about: PlayInfo, atLeast: Mode = "direct") => {
    const element = video.current;
    if (!element) return;
    const mine = ++turn.current;
    const current = () => turn.current === mine;
    unload();
    target.current = at;
    last.current = at;
    setPosition(at);
    setWaiting(true);
    setError("");

    const mode: Mode = wanted.height ? "convert"
      : atLeast === "direct" && wanted.audio === 0 && canPlay(about.directType, false) ? "direct"
      : atLeast !== "convert" && canPlay(about.videoType, true) ? "copy"
      : "convert";
    const heavier = () => {
      if (!current()) return;
      if (mode === "convert") {
        unload();
        setWaiting(false);
        setError("This video stopped working. Try again, or pick a lower quality.");
      } else void load(now(), settings.current.choice, about, mode === "direct" ? "copy" : "convert");
    };
    const begin = (offset: number | null) => {
      if (!current()) return;
      if (offset !== null && at - offset > 0.5) element.currentTime = at - offset;
      // Until it plays, the wanted moment is a better answer than the video's own clock.
      element.addEventListener("playing", () => { if (current()) target.current = null; }, { once: true });
      element.playbackRate = settings.current.speed;
      // Browsers can insist on a tap first. The play button is there for that.
      element.play().catch(() => { if (current()) setWaiting(false); });
    };
    element.onerror = () => { if (loaded.current && !hls.current) heavier(); };

    if (mode === "direct") {
      loaded.current = { mode, offset: 0, stream: null };
      element.onloadedmetadata = () => begin(0);
      element.src = `${base}/file?${query}`;
      return;
    }
    try {
      const started = await api<StreamStart>(`${base}/play`, "POST", { ...part, start: at, mode, ...wanted });
      if (!current()) {
        fetch(`/api/watch/streams/${started.stream}`, { method: "DELETE", keepalive: true }).catch(() => {});
        return;
      }
      loaded.current = { mode, offset: started.offset, stream: started.stream };
      const { default: Hls } = await import("hls.js/light");
      if (!current()) return;
      if (!Hls.isSupported()) {
        element.onloadedmetadata = () => begin(started.offset);
        element.src = started.url;
        return;
      }
      element.onloadedmetadata = null;
      // The list keeps growing while the server works ahead, so say where to begin.
      const player = new Hls({ startPosition: Math.max(0, at - started.offset), maxBufferLength: 60, backBufferLength: 60 });
      hls.current = player;
      let mended = false;
      player.on(Hls.Events.MANIFEST_PARSED, () => begin(null));
      player.on(Hls.Events.ERROR, (_, problem) => {
        if (!problem.fatal || !current()) return;
        if (problem.type === Hls.ErrorTypes.MEDIA_ERROR) {
          if (mended) return heavier();
          mended = true;
          return player.recoverMediaError();
        }
        // The stream closes when nobody watches for a while, so start a new one from here.
        const minute = Date.now() - 60_000;
        retries.current = [...retries.current.filter((time) => time > minute), Date.now()];
        if (retries.current.length <= 3) return void load(now(), settings.current.choice, about, mode);
        unload();
        setWaiting(false);
        setError("The connection to the server was lost.");
      });
      player.loadSource(started.url);
      player.attachMedia(element);
    } catch (reason) {
      if (!current()) return;
      if (mode === "copy") return heavier();
      setWaiting(false);
      setError(messageOf(reason));
    }
  }, [base, now, part, query, unload]);

  // This comes before loading, so on the way out the position is saved before the stream closes.
  useEffect(() => {
    if (!info) return;
    const timer = setInterval(() => save(), 10_000);
    const leave = () => save(true);
    window.addEventListener("pagehide", leave);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pagehide", leave);
      save(true);
    };
  }, [info, save]);

  // Look up each video, then start it where the person stopped.
  useEffect(() => {
    let stopped = false;
    played.current = false;
    setInfo(null);
    setError("");
    setWaiting(true);
    setCues([]);
    setSubtitle(null);
    setPosition(0);
    setAhead(0);
    api<PlayInfo>(`${base}/play?${query}`).then((next) => {
      if (stopped) return;
      setInfo(next);
      const same = { audio: 0, height: settings.current.choice.height };
      setChoice(same);
      const liked = recall(SUBTITLES_KEY);
      setSubtitle(liked === null ? null : next.subtitles.find(({ label }) => label === liked)?.track ?? null);
      document.title = `${[next.title, next.episodeName].filter(Boolean).join(", ")} | ${platformName}`;
      void load(next.position, same, next);
    }).catch((reason) => {
      if (stopped) return;
      setWaiting(false);
      setError(messageOf(reason));
    });
    return () => {
      stopped = true;
      turn.current++;
      clearTimeout(seekTimer.current);
      unload();
      video.current?.removeAttribute("src");
      video.current?.load();
    };
    // `load` changes together with `query`.
  }, [base, query]);

  useEffect(() => {
    const timer = setInterval(() => {
      const element = video.current;
      if (!element || !loaded.current) return;
      if (target.current === null) {
        last.current = now();
        setPosition(last.current);
      }
      const { buffered, currentTime } = element;
      for (let index = 0; index < buffered.length; index++) {
        if (buffered.start(index) <= currentTime + 0.5 && buffered.end(index) >= currentTime) setAhead(loaded.current.offset + buffered.end(index));
      }
    }, 200);
    return () => clearInterval(timer);
  }, [now]);

  useEffect(() => {
    setSubtitleNote("");
    setCues([]);
    if (subtitle === null) return;
    const controller = new AbortController();
    setSubtitleNote("Loading subtitles…");
    fetch(`${base}/subtitles?${query}&track=${encodeURIComponent(subtitle)}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error())))
      .then((text) => { setCues(parseSubtitles(text)); setSubtitleNote(""); })
      .catch(() => { if (!controller.signal.aborted) setSubtitleNote("The subtitles didn’t load."); });
    return () => controller.abort();
  }, [base, query, subtitle]);

  useEffect(() => {
    const saved = Number(recall(VOLUME_KEY) ?? 1);
    if (saved >= 0 && saved <= 1) setVolume(saved);
    const onFull = () => setFull(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", onFull);
    return () => document.removeEventListener("fullscreenchange", onFull);
  }, []);
  useEffect(() => {
    if (!video.current) return;
    video.current.volume = volume;
    video.current.muted = muted;
    video.current.playbackRate = speed;
  }, [volume, muted, speed]);

  const wake = useCallback(() => {
    setActive(true);
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setActive(false), 3000);
  }, []);
  useEffect(() => {
    wake();
    return () => clearTimeout(idleTimer.current);
  }, [wake]);

  const seek = useCallback((to: number) => {
    const element = video.current;
    if (!info || !element) return;
    const at = Math.min(Math.max(0, to), info.duration - 1);
    target.current = at;
    last.current = at;
    setPosition(at);
    clearTimeout(seekTimer.current);
    // Waits for the slider or the key presses to settle.
    seekTimer.current = setTimeout(() => {
      const here = loaded.current;
      const inside = here && at - here.offset;
      const ready = element.seekable.length ? element.seekable.end(element.seekable.length - 1) : 0;
      if (here && inside !== null && inside >= 0 && (here.mode === "direct" || inside < ready - 1)) {
        element.currentTime = inside;
        target.current = null;
        if (element.ended || element.paused) element.play().catch(() => {});
      } else void load(at, settings.current.choice, info, here?.mode ?? "direct");
    }, 250);
  }, [info, load]);

  const toggle = useCallback(() => {
    const element = video.current;
    if (!element || !loaded.current) return;
    if (element.paused) element.play().catch(() => {});
    else element.pause();
  }, []);

  const goTo = useCallback((next: { season: number; episode: number } | null | undefined) => {
    if (!next) return;
    save();
    window.history.replaceState(null, "", watchPath(movie, next));
    setPart({ season: next.season, episode: next.episode });
  }, [movie, save]);

  const leave = () => {
    if (cameFromApp()) router.back();
    else router.push(titlePath(movie));
  };

  const toggleFull = () => {
    const phone = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (box.current?.requestFullscreen) box.current.requestFullscreen().catch(() => {});
    // iPhones only let the video itself fill the screen.
    else phone?.webkitEnterFullscreen?.();
  };

  const change = (next: Partial<Choice>) => {
    if (!info) return;
    const wanted = { ...choice, ...next };
    setChoice(wanted);
    void load(now(), wanted, info);
  };
  const pickSubtitle = (track: string | null) => {
    setSubtitle(track);
    remember(SUBTITLES_KEY, info?.subtitles.find((item) => item.track === track)?.label ?? "");
  };

  const onKeyDown = (event: KeyboardEvent) => {
    wake();
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const element = event.target as HTMLElement;
    const control = element.closest("button, input, a");
    if (event.key === "Escape" && menu) return setMenu(false);
    if (element.closest(".playerMenu")) return;
    const slider = element.tagName === "INPUT";
    const actions: Record<string, () => void> = {
      k: toggle,
      f: toggleFull,
      m: () => setMuted((current) => !current),
      n: () => goTo(info?.next),
      c: () => pickSubtitle(subtitle === null ? info?.subtitles[0]?.track ?? null : null),
      ...(control ? {} : { " ": toggle }),
      ...(slider ? {} : { ArrowLeft: () => seek(now() - 10), ArrowRight: () => seek(now() + 10), ArrowUp: () => setVolume((value) => Math.min(1, value + 0.1)), ArrowDown: () => setVolume((value) => Math.max(0, value - 0.1)) }),
    };
    const action = actions[event.key.length === 1 ? event.key.toLowerCase() : event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };
  useEffect(() => { box.current?.focus(); }, []);

  const onSurface = (event: PointerEvent) => {
    if (event.button !== 0) return;
    if (menu) return setMenu(false);
    // A tap shows or hides the controls. A click pauses.
    if (event.pointerType === "mouse") toggle();
    else if (active && !paused) setActive(false);
    else wake();
  };

  useEffect(() => {
    if (!info || !("mediaSession" in navigator)) return;
    const { mediaSession } = navigator;
    mediaSession.metadata = new MediaMetadata({ title: info.episodeName ?? info.title, artist: info.episodeName ? info.title : "", artwork: movie.posterPath ? [{ src: imageUrl(movie.posterPath, "w342"), sizes: "342x513", type: "image/jpeg" }] : [] });
    const actions: [MediaSessionAction, (() => void) | null][] = [["seekbackward", () => seek(now() - 10)], ["seekforward", () => seek(now() + 10)], ["nexttrack", info.next ? () => goTo(info.next) : null], ["previoustrack", info.previous ? () => goTo(info.previous) : null]];
    for (const [name, action] of actions) mediaSession.setActionHandler(name, action);
    return () => {
      mediaSession.metadata = null;
      for (const [name] of actions) mediaSession.setActionHandler(name, null);
    };
  }, [info, movie.posterPath, goTo, now, seek]);

  const text = useMemo(() => cues.filter((cue) => cue.start <= position && cue.end > position).map((cue) => cue.text).join("\n"), [cues, position]);
  const duration = info?.duration ?? 0;
  const left = duration - position;
  const skipKey = "lightblub-intro-"+movie.id+"-"+part.season;
  const [skip,setSkip]=useState(85);
  useEffect(()=>{try{setSkip(Number(localStorage.getItem(skipKey))||85)}catch{setSkip(85)}},[skipKey]);
  const chapter = info?.chapters.find(c=>position>=c.start && position<c.end);
  const intro = chapter && /intro|opening|^op$/i.test(chapter.name);
  const credits = chapter && /end credits|closing|outro|^ed$|^credits$/i.test(chapter.name);
  const [hint,setHint] = useState("");
  const cast = async () => {
    const v=video.current as (HTMLVideoElement & {webkitShowPlaybackTargetPicker?:()=>void}) | null;
    try {
      if(v?.webkitShowPlaybackTargetPicker) return v.webkitShowPlaybackTargetPicker();
      if(v?.remote) return await v.remote.prompt();
      setHint("Use your browser’s Cast tab option to mirror playback.");
    } catch {setHint("No receiver selected. For protected streams, try Cast tab or Screen Mirroring.")}
  };
  const shown = active || paused || menu || error !== "";
  const percent = (value: number) => (duration ? Math.min(100, (value / duration) * 100) : 0);

  return (
    <div ref={box} className="player" data-idle={!shown || undefined} tabIndex={-1} onKeyDown={onKeyDown} onPointerMove={(event) => { if (event.pointerType === "mouse") wake(); }}>
      <video
        ref={video}
        playsInline
        poster={movie.backdropPath ? imageUrl(movie.backdropPath, "w1280") : undefined}
        onPlay={() => setPaused(false)}
        onPlaying={() => { played.current = true; setWaiting(false); }}
        onPause={() => { setPaused(true); if (loaded.current) save(); }}
        onWaiting={() => setWaiting(true)}
        onSeeked={() => { if (video.current && video.current.readyState > 2) setWaiting(false); }}
        onCanPlay={() => setWaiting(false)}
        onEnded={() => { if (info?.next) goTo(info.next); else if (info && loaded.current) { save(); leave(); } }}
      />
      <div className="playerSurface" onPointerUp={onSurface} onDoubleClick={toggleFull} />
      {text && <p className="playerSubtitles" data-raised={shown || undefined}><span>{text}</span></p>}
      {waiting && !error && <div className="playerWait" role="status"><span className="srOnly">Loading…</span></div>}
      {error && (
        <div className="playerError" role="alert">
          <p>{error}</p>
          <button type="button" className="button primary" onClick={() => (info ? void load(position, choice, info) : window.location.reload())}>Try again</button>
        </div>
      )}
      {!error && !waiting && paused && <button type="button" className="playerBig" onClick={toggle} aria-label="Play"><PlayIcon fill="currentColor" /></button>}
      {info?.next && duration > 0 && left < 30 && !error && (
        <button type="button" className="playerNext button primary" onClick={() => goTo(info.next)}><SkipForwardIcon />Next episode<span>{Math.max(0, Math.ceil(left))}</span></button>
      )}

      {shown && !menu && !error && info && <div className="absolute bottom-[130px] left-5 flex flex-wrap gap-2">
        {!credits && left>60 && (intro || (part.season>0 && position<300)) && <button className="button" onClick={()=>seek(intro ? chapter.end : position+skip)}>{intro?"Skip intro":`Skip intro · ${skip}s`}</button>}
        {(credits || (left<120 && left>30) || (left<=30 && !info.next)) && <button className="button" onClick={()=>{last.current=duration; if(info.next)goTo(info.next);else {save(true);leave()}}}>Skip credits</button>}
      </div>}
      <div className="playerTop">
        <button type="button" className="playerButton" onClick={leave} aria-label="Back"><ArrowLeftIcon /></button>
        <div><h1>{movie.title}</h1>{info?.episodeName && <p>{info.episodeName}</p>}</div>
        <button className="playerButton" aria-label="Cast or AirPlay" onClick={cast}><Cast/></button>
        <button className="playerButton" aria-label="Picture in picture" onClick={async()=>{try{if(document.pictureInPictureElement)await document.exitPictureInPicture();else await video.current?.requestPictureInPicture()}catch{setHint("Picture in picture is unavailable in this browser.")}}}><PictureInPicture2/></button>
      </div>
      {hint && <button role="status" className="absolute top-24 left-6 max-w-[80%] rounded-xl bg-black/90 p-4" onClick={()=>setHint("")}>{hint} ×</button>}

      <div className="playerBar">
        <div className="playerTime">
          <span>{clock(position)}</span>
          <input
            type="range"
            aria-label="Position"
            aria-valuetext={`${clock(position)} of ${clock(duration)}`}
            min={0}
            max={Math.max(1, Math.floor(duration))}
            step={1}
            value={Math.floor(position)}
            disabled={!info}
            style={{ background: `linear-gradient(to right, #fff ${percent(position)}%, rgb(255 255 255 / .5) ${percent(position)}% ${percent(Math.max(position, ahead))}%, rgb(255 255 255 / .22) ${percent(Math.max(position, ahead))}%)` }}
            onChange={(event) => { wake(); seek(Number(event.target.value)); }}
          />
          <span>-{clock(left)}</span>
        </div>
        <div className="playerButtons">
          <button type="button" className="playerButton" onClick={toggle} aria-label={paused ? "Play" : "Pause"}>{paused ? <PlayIcon fill="currentColor" /> : <PauseIcon fill="currentColor" />}</button>
          <button type="button" className="playerButton" onClick={() => seek(now() - 10)} aria-label="Back 10 seconds"><RotateCcwIcon /></button>
          <button type="button" className="playerButton" onClick={() => seek(now() + 10)} aria-label="Forward 10 seconds"><RotateCwIcon /></button>
          <div className="playerVolume">
            <button type="button" className="playerButton" onClick={() => setMuted(!muted)} aria-label={muted ? "Unmute" : "Mute"}>{muted || !volume ? <VolumeXIcon /> : <Volume2Icon />}</button>
            <input type="range" aria-label="Volume" min={0} max={1} step={0.05} value={muted ? 0 : volume} onChange={(event) => { setMuted(false); setVolume(Number(event.target.value)); remember(VOLUME_KEY, event.target.value); }} />
          </div>
          <span className="playerGap" />
          {info?.next && <button type="button" className="playerButton" onClick={() => goTo(info.next)} aria-label="Next episode"><SkipForwardIcon /></button>}
          <button type="button" className="playerButton" aria-expanded={menu} disabled={!info} onClick={() => setMenu(!menu)} aria-label="Subtitles, sound and quality"><SettingsIcon /></button>
          <button type="button" className="playerButton" onClick={toggleFull} aria-label={full ? "Leave full screen" : "Full screen"}>{full ? <MinimizeIcon /> : <MaximizeIcon />}</button>
        </div>
      </div>

      {menu && info && (
        <div className="playerMenu" role="dialog" aria-label="Subtitles, sound and quality">
          <Options title="Subtitles" value={subtitle ?? ""} options={[{ value: "", label: "Off" }, ...info.subtitles.map(({ track, label }) => ({ value: track, label }))]} pick={(value) => pickSubtitle(value || null)}>{subtitleNote || (!info.subtitles.length && "This video has none")}</Options>
          {info.audio.length > 1 && <Options title="Sound" value={String(choice.audio)} options={info.audio.map(({ track, label }) => ({ value: String(track), label }))} pick={(value) => change({ audio: Number(value) })} />}
          <Options title="Quality" value={String(choice.height)} options={[{ value: "0", label: "Original" }, ...[1080, 720, 480].filter((height) => height <= Math.max(480, info.height)).map((height) => ({ value: String(height), label: `${height}p` }))]} pick={(value) => change({ height: Number(value) })}>{choice.height === 0 && "Pick a lower one if it keeps stopping"}</Options>
          {part.season>0 && <Options title="Intro length" value={String(skip)} options={[30,45,60,75,85,90,100,120].map(s=>({value:String(s),label:s+"s"}))} pick={s=>{setSkip(Number(s));try{localStorage.setItem(skipKey,s)}catch{}}}>For this season on this device, when chapters are missing.</Options>}
          <Options title="Speed" value={String(speed)} options={[0.75, 1, 1.25, 1.5, 2].map((value) => ({ value: String(value), label: value === 1 ? "Normal" : `${value}×` }))} pick={(value) => setSpeed(Number(value))} />
        </div>
      )}
    </div>
  );
}

function Options({ title, value, options, pick, children }: { title: string; value: string; options: { value: string; label: string }[]; pick: (value: string) => void; children?: ReactNode }) {
  return (
    <fieldset>
      <legend>{title}</legend>
      {options.map((option) => (
        <label key={option.value}>
          <input type="radio" name={title} checked={option.value === value} onChange={() => pick(option.value)} />
          <CheckIcon aria-hidden="true" />{option.label}
        </label>
      ))}
      {children && <p>{children}</p>}
    </fieldset>
  );
}
