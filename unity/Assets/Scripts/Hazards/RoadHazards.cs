using System.Collections;
using UnityEngine;

namespace BikeRacerChampion
{
    /// <summary>Trigger volume on pothole / manhole / speed-breaker / oil prefabs (Collider.isTrigger = true). Rattles the bike and drops the combo.</summary>
    [RequireComponent(typeof(Collider))]
    public class RoadHazard : MonoBehaviour
    {
        public HazardType type = HazardType.Pothole;
        bool hit;
        void OnEnable() { hit = false; }
        void OnTriggerEnter(Collider other)
        {
            if (hit || !other.TryGetComponent<MotorcycleController>(out var bike)) return;
            hit = true; GameManager.I.HazardPenalty(type);
            if (type == HazardType.OilSlick) bike.Slip(1.1f, Random.value < 0.5f ? -1f : 1f);
            if (type == HazardType.Manhole && bike.Speed > 22f) bike.Slip(0.5f, Random.value < 0.5f ? -1f : 1f);
        }
    }

    /// <summary>
    /// Green E-Challan gantry. Each camera covers one lane and is "armed" (red lane light) or dormant.
    /// Passing under an armed camera flashes and WIPES the current run score. A warning toast shows 120 m before.
    /// Place one trigger BoxCollider per lane as children and assign them to <see cref="lanes"/>.
    /// </summary>
    public class ChallanGantry : MonoBehaviour, IRoadModule
    {
        [System.Serializable] public class LaneCam { public Collider zone; public Renderer lamp; public Light flash; [HideInInspector] public bool armed, fired; }
        public LaneCam[] lanes = new LaneCam[4];
        public Color armedColor = new Color(1, 0.1f, 0.05f) * 3f, safeColor = new Color(0.1f, 1f, 0.3f) * 2f;
        public Collider warnZone;
        static readonly int Emis = Shader.PropertyToID("_EmissionColor");
        MaterialPropertyBlock mpb;

        public void OnPlaced(int idx, bool twoWay, TrackConfig cfg)
        {
            // deterministic: always leave at least one safe lane; arm 1–2 lanes
            var rng = new System.Random(idx * 7919); int safe = rng.Next(0, lanes.Length); mpb ??= new MaterialPropertyBlock();
            for (int i = 0; i < lanes.Length; i++)
            {
                var c = lanes[i]; c.fired = false; c.armed = i != safe && rng.NextDouble() < 0.7;
                if (twoWay && i >= lanes.Length / 2) c.armed = false;                   // oncoming lanes are not ticketed
                if (c.lamp) { c.lamp.GetPropertyBlock(mpb); mpb.SetColor(Emis, c.armed ? armedColor : safeColor); c.lamp.SetPropertyBlock(mpb); }
                if (c.flash) c.flash.enabled = false;
            }
        }

        // Called by LaneTrigger children (see below)
        public void Pass(int lane, MotorcycleController bike)
        {
            var c = lanes[lane]; if (!c.armed || c.fired) return; c.fired = true;
            GameManager.I.ChallanTicket(); if (c.flash) StartCoroutine(Flash(c.flash));
        }
        IEnumerator Flash(Light l) { l.enabled = true; l.intensity = 40f; yield return new WaitForSeconds(0.18f); l.intensity = 0f; l.enabled = false; }
        void OnTriggerEnter(Collider other) { if (warnZone && other.TryGetComponent<MotorcycleController>(out _)) GameManager.I.ShowToast("E-CHALLAN CAMERA AHEAD — avoid the red lanes!", ToastKind.Warn); }
    }

    /// <summary>Child of a lane zone on the gantry: forwards the player entering that lane to the parent gantry.</summary>
    [RequireComponent(typeof(Collider))]
    public class ChallanLaneTrigger : MonoBehaviour
    {
        public ChallanGantry gantry; public int lane;
        void OnTriggerEnter(Collider other) { if (other.TryGetComponent<MotorcycleController>(out var b)) gantry.Pass(lane, b); }
    }

    /// <summary>
    /// Petrol station module: a lane-wide trigger under the canopy. While the bike is inside, fuel flows in and PKR is charged
    /// (3.2 PKR per %). Riding in at speed works, but refuel rate is faster the slower you roll. Not enough PKR → refuel stops.
    /// </summary>
    public class PetrolStation : MonoBehaviour, IRoadModule
    {
        public Renderer canopyGlow; public float refuelPercentPerSecond = 22f; public float maxSpeedKmhToRefuel = 70f;
        bool announced;
        public void OnPlaced(int idx, bool twoWay, TrackConfig cfg) { announced = false; }
        void OnTriggerEnter(Collider other) { if (!announced && other.TryGetComponent<MotorcycleController>(out _)) { announced = true; GameManager.I.ShowToast("PETROL PUMP — ride through the pump lane to refuel", ToastKind.Info); } }
        void OnTriggerStay(Collider other)
        {
            if (!other.TryGetComponent<MotorcycleController>(out var bike) || !bike.Alive || bike.Fuel >= 100f) return;
            float slow = Mathf.InverseLerp(maxSpeedKmhToRefuel * 1.6f, 10f, bike.SpeedKmh);             // faster fill when slower
            float add = Mathf.Min(100f - bike.Fuel, refuelPercentPerSecond * Mathf.Lerp(0.35f, 1f, slow) * Time.deltaTime);
            if (add <= 0f) return;
            if (!GameManager.I.TryPayFuel(add)) { GameManager.I.ShowToast("Not enough PKR!", ToastKind.Bad); return; }
            bike.Refuel(add); AudioManager.I?.Refuel();
        }
    }
}
