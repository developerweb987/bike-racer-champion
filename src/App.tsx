import { useCallback, useEffect, useRef, useState } from 'react';
import { Game } from './game/Game';
import { audio } from './audio/AudioEngine';
import { getSave, useSave } from './store/save';
import { BIKES } from './data/bikes';
import { TRACKS } from './data/tracks';
import type { BikeId, CamMode, GameMode, HudState, RunSummary, Toast } from './types';
import { Splash, MainMenu } from './components/Menu';
import { Garage } from './components/Garage';
import { Credits, Journal, MissionList, Missions, Record, Settings, SettingsPanel, Tracks } from './components/Screens';
import { HUD } from './components/HUD';
import { TouchControls } from './components/TouchControls';
import { Report } from './components/Report';
import { Credit, fmt } from './components/ui';
import { Leaderboard, RiderModal } from './components/Rider';
import { computeStats } from './data/bikes';

type ScreenId = 'rider' | 'leaderboard' | 'splash' | 'menu' | 'garage' | 'tracks' | 'record' | 'missions' | 'journal' | 'settings' | 'credits' | 'play' | 'report';
type PauseView = 'main' | 'settings' | 'missions' | 'credits';

const isTouchDevice = () => typeof window !== 'undefined' && (('ontouchstart' in window) || window.matchMedia?.('(pointer: coarse)').matches);
const CAM_NAME: Record<CamMode, string> = { chase: 'Chase cam', fpv: 'Handlebar cam', low: 'Action low cam' };

export default function App() {
  const save = useSave();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [screen, setScreen] = useState<ScreenId>('splash');
  const [paused, setPaused] = useState(false);
  const [pauseView, setPauseView] = useState<PauseView>('main');
  const [hud, setHud] = useState<HudState | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [flash, setFlash] = useState<{ id: number; kind: string } | null>(null);
  const [report, setReport] = useState<RunSummary | null>(null);
  const [radio, setRadio] = useState(false);
  const [cam, setCam] = useState<CamMode>('chase');
  const [preview, setPreview] = useState<BikeId>(save.bike);
  const [lastRun, setLastRun] = useState<{ mode: GameMode } | null>(null);
  const touch = useRef(isTouchDevice()).current;
  const [rotHint, setRotHint] = useState(true);
  useEffect(() => { if (screen === 'play' && touch && rotHint) { const t = setTimeout(() => setRotHint(false), 6000); return () => clearTimeout(t); } }, [screen, touch, rotHint]);
  const screenRef = useRef(screen); screenRef.current = screen;
  const toastId = useRef(0);

  /* ---------------------------------------------------------------- game */
  useEffect(() => {
    const addToast = (text: string, kind: Toast['kind']) => {
      const id = ++toastId.current;
      setToasts((t) => [...t.slice(-3), { id, text, kind }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600);
    };
    const s0 = getSave();
    const g = new Game(canvasRef.current!, {
      onHud: setHud,
      onToast: addToast,
      onEnd: (r) => { setReport(r); setScreen('report'); },
      onFlash: (kind) => { setFlash({ id: ++toastId.current, kind }); },
    }, s0.settings);
    gameRef.current = g;
    // debug hook for automated testing only (?debug in the URL)
    if (new URLSearchParams(location.search).has('debug')) (window as unknown as { __game?: Game }).__game = g;
    g.setSettings(s0.settings);
    return () => { g.dispose(); gameRef.current = null; };
  }, []);

  // keep game in sync with saved settings / selection
  useEffect(() => { gameRef.current?.setSettings(save.settings); }, [save.settings]);
  useEffect(() => { if (screen !== 'play' && screen !== 'report') gameRef.current?.setTrack(save.track); }, [save.track, screen]);
  const prevBike = save.bikes[preview];
  useEffect(() => {
    const g = gameRef.current; if (!g || screen === 'play' || screen === 'report') return;
    const id = screen === 'garage' ? preview : save.bike;
    const b = save.bikes[id];
    g.setBike(id, b.color, b.up);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, preview, save.bike, prevBike.color, JSON.stringify(prevBike.up), save.bikes[save.bike].color, JSON.stringify(save.bikes[save.bike].up)]);

  useEffect(() => {
    const g = gameRef.current; if (!g) return;
    if (screen === 'garage') { if (g.view === 'play') g.quitToMenu(); g.setView('garage'); }
    else if (screen !== 'play' && screen !== 'report') { if (g.view === 'play') g.quitToMenu(); else g.setView('menu'); }
  }, [screen]);

  /* ------------------------------------------------------------- actions */
  const unlockAudio = () => { audio.init(); audio.setVolumes(save.settings.volMaster, save.settings.volGame, save.settings.volRadio); };
  const start = useCallback((mode: GameMode) => {
    const g = gameRef.current; if (!g) return;
    unlockAudio();
    setReport(null); setPaused(false); setPauseView('main'); setHud(null); setToasts([]);
    setLastRun({ mode });
    g.startRun(mode, getSave().track);
    setCam(g.camMode);
    setScreen('play');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const toMenu = () => { setReport(null); setPaused(false); setScreen('menu'); };
  const setPause = (on: boolean, view: PauseView = 'main') => { setPaused(on); setPauseView(view); gameRef.current?.pause(on); };
  const toggleRadio = () => { const on = audio.toggleRadio(); setRadio(on); };
  const cycleCam = () => { const g = gameRef.current; if (!g) return; const c = g.cycleCamera(); setCam(c); pushToast(CAM_NAME[c]); };
  const pushToast = (text: string) => { const id = ++toastId.current; setToasts((t) => [...t.slice(-3), { id, text, kind: 'info' }]); setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 1800); };

  const share = async (r: RunSummary) => {
    const text = `🏍️ Bike Racer Champion — I scored ${fmt(r.score)} on ${TRACKS[r.track].name} (${r.mode === 'escape' ? 'Escape Mode' : 'Chill Ride'}) with the ${BIKES[r.bike].name}! ${r.closeCalls} close calls, x${r.bestMult} combo. Can you beat it? Game by HA Khan`;
    try {
      if (navigator.share) await navigator.share({ title: 'Bike Racer Champion', text, url: location.href });
      else { await navigator.clipboard.writeText(text + ' ' + location.href); pushToast('Score copied to clipboard!'); }
    } catch { /* cancelled */ }
  };

  /* --------------------------------------------------------------- keys */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      const sc = screenRef.current;
      if (sc === 'splash') return;
      if (k === 'r' && !e.repeat) { toggleRadio(); return; }
      if (sc === 'play') {
        if (k === 'escape' && !e.repeat) { setPaused((p) => { const n = !p; gameRef.current?.pause(n); if (n) setPauseView('main'); return n; }); }
        else if (k === 'c' && !e.repeat) cycleCam();
        else if (k === 'p' && !e.repeat) setPaused((p) => { if (p) { gameRef.current?.pause(false); return false; } gameRef.current?.pause(true); setPauseView('missions'); return true; });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // pause automatically when tab hidden
  useEffect(() => {
    const vis = () => { if (document.hidden && screenRef.current === 'play') setPause(true); };
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const topSpeed = computeStats(save.bike, save.bikes[save.bike].up).topSpeed;
  const back = () => setScreen('menu');

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#05070c]">
      <div className="absolute inset-0"><canvas ref={canvasRef} className="h-full w-full" /></div>

      {screen === 'splash' && <Splash onDone={() => { unlockAudio(); setScreen(getSave().nickname ? 'menu' : 'rider'); }} />}
      {screen === 'rider' && <RiderModal first={!save.nickname} onDone={() => setScreen('menu')} onCancel={() => setScreen('menu')} />}
      {screen === 'leaderboard' && <Leaderboard onBack={back} />}
      {(screen === 'menu' || screen === 'rider') && <MainMenu onPlay={start} onGo={(d) => setScreen(d)} />}
      {screen === 'garage' && <Garage onBack={back} onPreview={setPreview} />}
      {screen === 'tracks' && <Tracks onBack={back} onPlay={start} />}
      {screen === 'record' && <Record onBack={back} />}
      {screen === 'missions' && <Missions onBack={back} />}
      {screen === 'journal' && <Journal onBack={back} onOpen={(r) => { setReport(r); setScreen('report'); setLastRun({ mode: r.mode }); }} />}
      {screen === 'settings' && <Settings onBack={back} />}
      {screen === 'credits' && <Credits onBack={back} />}

      {screen === 'play' && hud && (
        <>
          <HUD hud={hud} settings={save.settings} cam={cam} radioOn={radio} touch={touch} topSpeed={topSpeed}
            onPause={() => setPause(true)} onCam={cycleCam} onRadio={toggleRadio} onMissions={() => setPause(true, 'missions')} />
          {touch && !paused && <TouchControls settings={save.settings} escape={hud.mode === 'escape'} onCam={cycleCam} />}
        </>
      )}

      {/* dismissible rotate hint: portrait phones only, both orientations stay fully playable */}
      {screen === 'play' && touch && rotHint && !paused && (
        <div className="pointer-events-none absolute inset-x-0 top-[10.5rem] z-20 hidden justify-center portrait:flex">
          <button className="chip pointer-events-auto !bg-black/70 !text-[10px]" onClick={() => setRotHint(false)}>📱↻ Rotate for best view · tap to hide</button>
        </div>
      )}

      {/* toasts */}
      {(screen === 'play' || screen === 'report') && (
        <div className="pointer-events-none absolute inset-x-0 top-28 z-20 flex flex-col items-center gap-1.5 portrait:top-[18.5rem]">
          {toasts.map((t) => (
            <div key={t.id} className={`rounded-xl border px-4 py-1.5 text-sm font-extrabold uppercase tracking-wide shadow-lg backdrop-blur ${t.kind === 'good' ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-100' : t.kind === 'bad' ? 'border-red-400/70 bg-red-600/40 text-red-50' : t.kind === 'warn' ? 'border-amber-400/70 bg-amber-500/30 text-amber-50' : 'border-white/25 bg-black/55 text-white'}`} style={{ animation: 'toastIn .25s ease both' }}>{t.text}</div>
          ))}
        </div>
      )}

      {/* camera flash / crash vignette */}
      {flash && (
        <div key={flash.id} className="pointer-events-none absolute inset-0 z-20" onAnimationEnd={() => setFlash(null)}
          style={{ background: flash.kind === 'camera' ? '#fff' : flash.kind === 'crash' ? 'radial-gradient(circle, transparent 20%, rgba(255,0,0,.55))' : 'radial-gradient(circle, transparent 40%, rgba(80,200,255,.35))', animation: `flashAnim ${flash.kind === 'camera' ? 0.55 : 0.8}s ease-out forwards` }} />
      )}

      {/* pause */}
      {paused && screen === 'play' && (
        <div className="safe-pad absolute inset-0 z-30 flex items-center justify-center bg-black/65">
          <div className="glass rise flex max-h-full w-full max-w-md flex-col gap-3 overflow-y-auto p-5" style={{ touchAction: 'pan-y' }}>
            {pauseView === 'main' && (<>
              <h2 className="title-font text-center text-3xl text-amber-300">Paused</h2>
              <button className="btn btn-primary !py-3" onClick={() => setPause(false)}>▶ Resume</button>
              <button className="btn" onClick={() => { setPaused(false); start(lastRun?.mode ?? 'chill'); }}>↻ Restart run</button>
              <button className="btn" onClick={() => setPauseView('missions')}>🎯 Missions</button>
              <button className="btn" onClick={() => setPauseView('settings')}>⚙️ Settings</button>
              <button className="btn" onClick={() => setPauseView('credits')}>ℹ️ Credits</button>
              <button className="btn btn-danger" onClick={() => { setPaused(false); toMenu(); }}>⏏ Quit to menu</button>
              <div className="flex justify-center pt-1"><Credit /></div>
            </>)}
            {pauseView === 'settings' && (<><h3 className="title-font text-2xl text-amber-300">Settings</h3><SettingsPanel /><button className="btn" onClick={() => setPauseView('main')}>◀ Back</button></>)}
            {pauseView === 'missions' && (<><h3 className="title-font text-2xl text-amber-300">Missions</h3><MissionList /><button className="btn" onClick={() => setPauseView('main')}>◀ Back</button></>)}
            {pauseView === 'credits' && (
              <div className="flex flex-col items-center gap-3 text-center">
                <h3 className="title-font text-3xl">Bike Racer <span className="text-amber-400">Champion</span></h3>
                <div className="stamp text-amber-300">Developed by HA Khan</div>
                <p className="text-xs italic text-white/60">Karachi Roads. Challan Se Bacho. Champion Bano.</p>
                <button className="btn" onClick={() => setPauseView('main')}>◀ Back</button>
              </div>
            )}
          </div>
        </div>
      )}

      {screen === 'report' && report && (
        <Report r={report}
          onShare={() => share(report)}
          onAgain={() => start(report.mode)}
          onGarage={() => { setReport(null); setScreen('garage'); }}
          onMenu={toMenu} />
      )}
    </div>
  );
}
