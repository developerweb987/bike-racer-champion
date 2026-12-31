using UnityEngine;

namespace BikeRacerChampion
{
    /// <summary>
    /// WebGL-friendly audio: everything is a short compressed AudioClip played through pooled AudioSources (no streaming, no threads).
    /// Engine = one looping clip whose pitch/volume follow RPM (per-bike base pitch, CG125 'thump' via a low-pass + gain boost).
    /// Browsers block audio until a user gesture — call <see cref="Unlock"/> from the first button press (the Splash "tap to start").
    /// </summary>
    public class AudioManager : MonoBehaviour
    {
        public static AudioManager I { get; private set; }
        [Header("Clips (assign in Inspector)")]
        public AudioClip engineLoop, sirenLoop, horn, trafficHorn, crash, shutter, nitro, pop, rattle, nearMiss, pickup, tool, refuel, scrape, beep, click;
        public AudioClip[] fm91;                                   // radio "tracks" / jingles looped one after another
        [Range(0, 1)] public float master = 0.8f, engineVol = 0.8f, radioVol = 0.5f;

        AudioSource engine, siren, radio, sfx; AudioLowPassFilter engineLP; MotorcycleController bike; float basePitch = 1f, loud = 1f; int radioIdx; bool radioOn, engineOn;
        readonly AudioSource[] pool = new AudioSource[8]; int poolI;

        void Awake()
        {
            if (I != null) { Destroy(gameObject); return; }
            I = this;
            engine = Make(true); engineLP = engine.gameObject.AddComponent<AudioLowPassFilter>(); siren = Make(true); radio = Make(false);
            for (int i = 0; i < pool.Length; i++) pool[i] = Make(false);
            engine.clip = engineLoop; siren.clip = sirenLoop; engine.playOnAwake = false;
            var prof = PlayerStore.HasProfile ? PlayerStore.Current : null; if (prof != null) { master = prof.volMaster; engineVol = prof.volEngine; radioVol = prof.volRadio; }
        }
        AudioSource Make(bool loop) { var go = new GameObject("src"); go.transform.SetParent(transform); var s = go.AddComponent<AudioSource>(); s.loop = loop; s.playOnAwake = false; s.spatialBlend = 0f; return s; }

        public void Unlock() { AudioListener.pause = false; AudioListener.volume = master; }
        public void SetVolumes(float m, float e, float r) { master = m; engineVol = e; radioVol = r; AudioListener.volume = m; }

        // ---------- engine ----------
        public void StartEngine(BikeId id, float exhaustLoudness)
        {
            bike = GameManager.I.player; var spec = BikeCatalog.Get(id); basePitch = spec.engineBasePitch; loud = 0.7f + exhaustLoudness * 0.6f;
            engineLP.cutoffFrequency = Mathf.Lerp(2400f, 9000f, exhaustLoudness);                 // CG125: more open top-end, bigger thump
            if (engineLoop) { engine.Play(); engineOn = true; }
        }
        public void StopEngine() { engineOn = false; engine.Stop(); Siren(false); }
        public void PauseEngine(bool p) { if (p) engine.Pause(); else if (engineOn) engine.UnPause(); }

        void Update()
        {
            if (engineOn && bike)
            {
                float r = bike.Rpm01; bool gas = bike.Fuel > 0 && RiderInput.Gas;
                engine.pitch = Mathf.Lerp(basePitch * 0.7f, basePitch * 2.1f, r) * (bike.NitroActive ? 1.08f : 1f);
                engine.volume = engineVol * loud * Mathf.Lerp(0.45f, 1f, gas ? 1f : 0.35f) * (0.55f + 0.45f * r);
            }
            if (RiderInput.RadioDown && GameManager.I == null) ToggleRadio();
            if (radioOn && !radio.isPlaying && fm91 != null && fm91.Length > 0) { radio.clip = fm91[radioIdx++ % fm91.Length]; radio.volume = radioVol; radio.Play(); }
        }

        // ---------- radio ----------
        public void ToggleRadio() { radioOn = !radioOn; if (!radioOn) radio.Stop(); GameManager.I?.ShowToast(radioOn ? "📻 FM 91 ON" : "📻 FM 91 OFF", ToastKind.Info); }

        // ---------- siren ----------
        public void Siren(bool on) { if (!sirenLoop) return; if (on && !siren.isPlaying) { siren.volume = 0f; siren.Play(); } else if (!on) siren.Stop(); }
        public void SirenProximity(float p) { if (siren.isPlaying) { siren.volume = p * 0.8f; siren.pitch = 0.95f + p * 0.12f; } }

        // ---------- one-shots ----------
        void Play(AudioClip c, float vol = 1f, float pitch = 1f) { if (!c) return; var s = pool[poolI++ % pool.Length]; s.pitch = pitch; s.PlayOneShot(c, vol); }
        public void Horn() => Play(horn, 0.9f, Random.Range(0.97f, 1.03f));
        public void TrafficHorn() => Play(trafficHorn, 0.5f, Random.Range(0.85f, 1.2f));
        public void Crash() => Play(crash);
        public void Shutter() => Play(shutter);
        public void Nitro() => Play(nitro);
        public void Pop() => Play(pop, 0.7f, Random.Range(0.9f, 1.15f));
        public void Rattle() => Play(rattle);
        public void NearMiss() => Play(nearMiss, 0.6f);
        public void Pickup() => Play(pickup);
        public void Tool() => Play(tool);
        public void Refuel() { if (!pool[0].isPlaying) Play(refuel, 0.5f); }
        public void Scrape() => Play(scrape, 0.6f);
        public void Beep(float freq, float vol = 0.25f) => Play(beep, vol, freq / 520f);
        public void Click() => Play(click, 0.5f);
    }
}
