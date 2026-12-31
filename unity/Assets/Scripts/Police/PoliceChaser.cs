using UnityEngine;

namespace BikeRacerChampion
{
    /// <summary>
    /// Sindh Police "Dala" (pickup with a siren bar) that hunts the player in Escape Mode.
    /// The gap shrinks when you are slow, graze traffic, crash into hazards or slip; it grows when you ride fast, use Nitro or drop tools.
    /// Gap &lt; 3 m = BUSTED. Surviving 40 s of the current wanted level raises it (max 5 stars); losing it for 6 s counts as an escape.
    /// </summary>
    public class PoliceChaser : MonoBehaviour
    {
        public MotorcycleController player; public Light red, blue; public Transform[] wheels; public float wheelRadius = 0.36f;
        public float gap = 42f, x;
        public bool Active { get; private set; }
        float v = 14f, spikeSlow, oilSpin, decoyT, lostT, wantedT, sirenFlip;
        public float StarProgress => Mathf.Clamp01(wantedT / 40f);
        public float Gap => gap;

        public void SetActive(bool on)
        {
            Active = on; gameObject.SetActive(on); AudioManager.I?.Siren(on);
            if (!on) return; gap = 42f; v = 14f; x = player.X; spikeSlow = oilSpin = decoyT = lostT = wantedT = 0f; Place();
        }

        void Update()
        {
            if (!Active || GameManager.I.State != GameState.Playing) return;
            float dt = Time.deltaTime; var run = GameManager.I.Run;
            float wanted = run.wanted;
            // police cruising speed scales with wanted stars; players beat it by staying fast
            float want = player.Speed + (wanted - 2.6f) * 1.6f; if (decoyT > 0f) { decoyT -= dt; want = 6f; } if (spikeSlow > 0f) { spikeSlow -= dt; want = 3f; } if (oilSpin > 0f) { oilSpin -= dt; want = 0f; }
            v = Mathf.MoveTowards(v, Mathf.Max(0f, want), (want > v ? 7f : 14f) * dt);
            gap += (player.Speed - v) * dt;
            if (player.Speed < 10f) gap -= 3f * dt;                         // loitering is punished
            gap = Mathf.Clamp(gap, 0f, 220f);
            x = Mathf.MoveTowards(x, player.X, dt * (decoyT > 0 ? 0.5f : 3.2f));
            Place();

            wantedT += dt; if (wantedT > 40f && run.wanted < 5) { run.wanted++; wantedT = 0f; GameManager.I.ShowToast($"WANTED LEVEL {run.wanted}", ToastKind.Warn); }
            lostT = gap > 130f ? lostT + dt : 0f;
            if (lostT > 6f) { lostT = 0f; gap = 55f; GameManager.I.PoliceEscaped(); }
            if (gap < 3f && player.Alive) GameManager.I.EndRun(RunEndCause.Busted);

            sirenFlip += dt * 8f; bool f = ((int)sirenFlip & 1) == 0;
            if (red) red.intensity = f ? 8f : 0f; if (blue) blue.intensity = f ? 0f : 8f;
            AudioManager.I?.SirenProximity(Mathf.Clamp01(1f - gap / 80f));
            if (wheels != null) foreach (var w in wheels) if (w) w.Rotate(v / wheelRadius * dt * Mathf.Rad2Deg, 0, 0, Space.Self);
        }

        void Place() { transform.position = new Vector3(x, 0, player.transform.position.z - gap); transform.rotation = Quaternion.Euler(0, oilSpin > 0 ? Time.time * 360f : 0f, 0); }

        // tool hooks (ToolInventory spawns trap objects that call these when the Dala reaches them)
        public void HitSpikes() { spikeSlow = 2.4f; }
        public void HitOil() { oilSpin = 1.6f; }
        public void Decoy() { decoyT = 4f; }
        public void Slow(float seconds) { spikeSlow = Mathf.Max(spikeSlow, seconds); }
    }
}
