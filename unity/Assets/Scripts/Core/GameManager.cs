using System;
using System.Collections;
using UnityEngine;

namespace BikeRacerChampion
{
    [Serializable]
    public class RunStats
    {
        public double score; public int mult = 1; public float multTimer; public int combo;
        public float distance, topSpeedKmh, time; public int closeCalls, bestMult = 1, escapes, challans; public float fuelSpentPct;
        public int wanted = 1; public int earnedPkr; public bool newBest; public RunEndCause cause;
        public int Score => (int)score;
    }

    public class RunSummary
    {
        public string nickname; public GameMode mode; public TrackId track; public BikeId bike; public RunStats stats;
    }

    /// <summary>
    /// Central coordinator: state machine, run lifecycle, scoring/combo (x1–x7), E-challan wipes, PKR economy, persistence and leaderboard submit.
    /// One instance lives in the Game scene; everything else talks to it through events and the static I.
    /// </summary>
    public class GameManager : MonoBehaviour
    {
        public static GameManager I { get; private set; }

        [Header("Scene references")]
        public MotorcycleController player;
        public TrafficManager traffic;
        public RoadStreamer road;
        public PoliceChaser police;
        public ToolInventory tools;
        public CameraRig cameraRig;
        public TrackConfig[] tracks;
        public GameObject[] bikePrefabs;                // CD70, CG125, GS150 visual rigs (each includes RiderAnimator + anchors)

        [Header("Tuning")]
        public float multWindow = 3.0f;                  // seconds to chain close calls
        public int maxMultiplier = 7;
        public float petrolPkrPerPercent = 3.2f;

        public GameState State { get; private set; } = GameState.Boot;
        public GameMode Mode { get; private set; }
        public TrackId Track { get; private set; }
        public bool TwoWay { get; set; }
        public RunStats Run { get; private set; } = new RunStats();
        public RunSummary LastRun { get; private set; }

        public event Action<GameState> StateChanged;
        public event Action<string, ToastKind> Toast;
        public event Action<RunSummary> RunEnded;
        public event Action<int> MultiplierChanged;
        public event Action ChallanFlash;

        GameObject bikeVisual;

        void Awake()
        {
            if (I != null && I != this) { Destroy(gameObject); return; }
            I = this; Application.targetFrameRate = 60; QualitySettings.vSyncCount = 0;
            RiderInput.AutoThrottle = Application.isMobilePlatform;
        }

        void Start()
        {
            if (player) { player.Crashed += () => EndRun(RunEndCause.Crash); player.WheelieStyle += pts => { if (State == GameState.Playing) Run.score += pts * Run.mult; }; }
            SetState(PlayerStore.HasProfile ? GameState.Menu : GameState.NicknameEntry);
        }

        void SetState(GameState s) { State = s; StateChanged?.Invoke(s); }
        public void SignedIn() { SetState(GameState.Menu); }
        public void ShowToast(string msg, ToastKind k = ToastKind.Info) => Toast?.Invoke(msg, k);

        // ------------------------------------------------------------------ run lifecycle
        public void StartRun(GameMode mode, TrackId track)
        {
            var prof = PlayerStore.Current; Mode = mode; Track = track; prof.selectedMode = mode; prof.selectedTrack = track;
            Run = new RunStats();
            var cfg = Array.Find(tracks, t => t.id == track) ?? tracks[0];
            road.Build(cfg, TwoWay);
            SpawnBikeVisual(prof.selectedBike);
            player.ResetForRun(BikeCatalog.Build(prof.selectedBike, prof.Bike(prof.selectedBike)), -1.8f);
            player.transform.position = new Vector3(-1.8f, 0, 0);
            traffic.Begin(cfg, TwoWay);
            police.SetActive(mode == GameMode.Escape);
            tools.Clear();
            cameraRig.Snap();
            AudioManager.I?.StartEngine(prof.selectedBike, player.Spec.exhaustLoudness);
            StartCoroutine(prof.countdownEnabled ? CountdownThenGo() : GoNow());
        }

        IEnumerator GoNow() { SetState(GameState.Playing); yield break; }
        IEnumerator CountdownThenGo()
        {
            SetState(GameState.Countdown); player.SetSpeedImmediate(0f);
            for (int i = 3; i >= 1; i--) { CountdownTick?.Invoke(i); AudioManager.I?.Beep(520f); yield return new WaitForSeconds(1f); }
            CountdownTick?.Invoke(0); AudioManager.I?.Beep(1040f, 0.45f);
            float goAt = Time.time; SetState(GameState.Playing); player.SetSpeedImmediate(0f);
            // "Perfect Launch": throttle pressed within 0.15 s before .. 0.5 s after GO
            float pressedAt = -9f; float end = Time.time + 0.6f;
            while (Time.time < end) { if (Input.GetKeyDown(KeyCode.W) || Input.GetKeyDown(KeyCode.UpArrow) || RiderInput.TouchGas) pressedAt = pressedAt < 0 ? Time.time : pressedAt; yield return null; }
            if (pressedAt > 0 && pressedAt - goAt < 0.5f) { player.SetSpeedImmediate(13f); player.AddNitro(25f); Run.score += 300; ShowToast("PERFECT LAUNCH! +BOOST", ToastKind.Good); }
            else player.SetSpeedImmediate(Mathf.Max(player.Speed, 9f));
        }
        public event Action<int> CountdownTick;

        void SpawnBikeVisual(BikeId id)
        {
            if (bikeVisual) Destroy(bikeVisual);
            var prefab = bikePrefabs != null && bikePrefabs.Length > (int)id ? bikePrefabs[(int)id] : null;
            if (!prefab) return;
            bikeVisual = Instantiate(prefab, player.transform);
            var rig = bikeVisual.GetComponent<BikeRig>();           // helper on the prefab that exposes pivots to the controller
            if (rig) rig.Bind(player, PlayerStore.Current.Bike(id).colorIndex);
        }

        public void Pause(bool on)
        {
            if (State != GameState.Playing && State != GameState.Paused) return;
            Time.timeScale = on ? 0f : 1f; SetState(on ? GameState.Paused : GameState.Playing); AudioManager.I?.PauseEngine(on);
        }

        public void QuitToMenu() { Time.timeScale = 1f; EndRunSilently(); SetState(GameState.Menu); }
        void EndRunSilently() { traffic.End(); police.SetActive(false); AudioManager.I?.StopEngine(); }

        void Update()
        {
            if (State == GameState.Playing)
            {
                float dt = Time.deltaTime;
                Run.time += dt; Run.distance = Mathf.Max(Run.distance, 0f) + player.Speed * dt;
                Run.topSpeedKmh = Mathf.Max(Run.topSpeedKmh, player.SpeedKmh);
                Run.score += player.Speed * dt * 0.35 * Run.mult;                              // distance score
                if (Run.mult > 1) { Run.multTimer -= dt; if (Run.multTimer <= 0f) BreakCombo(); }
                if (player.Fuel <= 0f && player.Speed < 0.8f) EndRun(RunEndCause.OutOfFuel);
                if (RiderInput.PauseDown) Pause(true);
                if (RiderInput.CameraDown) cameraRig.Cycle();
                if (RiderInput.RadioDown) AudioManager.I?.ToggleRadio();
                if (RiderInput.HornDown) AudioManager.I?.Horn();
                if (RiderInput.ToolDown) tools.UseFirst(player);
            }
            else if (State == GameState.Paused && RiderInput.PauseDown) Pause(false);
        }

        // ------------------------------------------------------------------ scoring
        public void CloseCall(float severity, string what)
        {
            if (State != GameState.Playing) return;
            Run.closeCalls++; Run.combo++; Run.multTimer = multWindow;
            int newMult = Mathf.Clamp(1 + Run.combo / 2, 1, maxMultiplier);           // x2 after 2 chained close calls … x7
            if (newMult != Run.mult) { Run.mult = newMult; Run.bestMult = Mathf.Max(Run.bestMult, newMult); MultiplierChanged?.Invoke(newMult); }
            Run.score += 120 * severity * Run.mult;
            ShowToast($"CLOSE CALL  x{Run.mult}  ({what})", ToastKind.Good); AudioManager.I?.NearMiss();
            player.Shake = Mathf.Max(player.Shake, 0.3f);
        }

        public void BreakCombo() { if (Run.mult > 1) ShowToast("Combo lost", ToastKind.Warn); Run.mult = 1; Run.combo = 0; MultiplierChanged?.Invoke(1); }
        public void HazardPenalty(HazardType h)
        {
            BreakCombo(); Run.score = Math.Max(0, Run.score - 80);
            player.Bump(h == HazardType.SpeedBreaker ? 1.3f : 0.9f); AudioManager.I?.Rattle();
            ShowToast(h == HazardType.Pothole ? "POTHOLE!" : h == HazardType.Manhole ? "OPEN MANHOLE!" : h == HazardType.SpeedBreaker ? "SPEED BREAKER" : "OIL!", ToastKind.Bad);
        }

        /// <summary>Passing under an active E-Challan camera wipes the run score.</summary>
        public void ChallanTicket()
        {
            if (State != GameState.Playing) return;
            Run.score = 0; Run.challans++; BreakCombo(); ChallanFlash?.Invoke(); AudioManager.I?.Shutter();
            ShowToast("E-CHALLAN! Score wiped.", ToastKind.Bad);
        }

        public bool TryPayFuel(float percent)
        {
            float cost = percent * petrolPkrPerPercent;
            var prof = PlayerStore.Current; float wallet = prof.pkr + Run.earnedPkr - Run.fuelSpentPct * petrolPkrPerPercent;
            if (wallet < cost) return false;
            Run.fuelSpentPct += percent; return true;
        }
        public void PoliceEscaped() { Run.escapes++; Run.score += 600 * Run.mult; ShowToast("ESCAPED THE DALA!  +600", ToastKind.Good); }

        // ------------------------------------------------------------------ end of run
        public void EndRun(RunEndCause cause)
        {
            if (State != GameState.Playing && State != GameState.Paused) return;
            Time.timeScale = 1f; Run.cause = cause; EndRunSilently();
            var prof = PlayerStore.Current;
            Run.earnedPkr = Mathf.Max(0, Mathf.FloorToInt((float)Run.score / 25f) + Run.closeCalls * 10 + Run.escapes * 150 - Mathf.RoundToInt(Run.fuelSpentPct * petrolPkrPerPercent));
            int best = Mode == GameMode.Escape ? prof.bestEscape : prof.bestChill;
            Run.newBest = Run.Score > best;
            if (Mode == GameMode.Escape) prof.bestEscape = Mathf.Max(prof.bestEscape, Run.Score); else prof.bestChill = Mathf.Max(prof.bestChill, Run.Score);
            prof.pkr += Run.earnedPkr; prof.totalRuns++; prof.totalDistanceM += Run.distance; prof.longestRunM = Mathf.Max(prof.longestRunM, Run.distance);
            prof.topSpeedKmh = Mathf.Max(prof.topSpeedKmh, Run.topSpeedKmh); prof.bestMultiplier = Mathf.Max(prof.bestMultiplier, Run.bestMult);
            prof.escapes += Run.escapes; prof.challans += Run.challans; PlayerStore.Save();

            Leaderboard.Service.Submit(new LeaderboardEntry { nickname = prof.nickname, bike = prof.selectedBike, track = Track, mode = Mode, score = Run.Score, distanceM = Run.distance, utcTicks = DateTime.UtcNow.Ticks });
            LastRun = new RunSummary { nickname = prof.nickname, mode = Mode, track = Track, bike = prof.selectedBike, stats = Run };
            SetState(GameState.RunOver); RunEnded?.Invoke(LastRun);
        }
    }
}
