using System.Collections.Generic;
using UnityEngine;

namespace BikeRacerChampion
{
    /// <summary>
    /// Pooled endless road. Segments are 40 m and recycled behind the player; special modules (challan gantry, info gantry,
    /// petrol station, overpass, Saddar arch) are chosen DETERMINISTICALLY from the segment index so cameras/pumps are fair and repeatable.
    /// </summary>
    public class RoadStreamer : MonoBehaviour
    {
        public const float SegLen = 40f;
        public MotorcycleController player;
        public int segmentsAhead = 11;

        class Slot { public int index; public GameObject segment; public GameObject module; public GameObject moduleSrc; }
        readonly List<Slot> slots = new List<Slot>();
        readonly Dictionary<GameObject, Queue<GameObject>> pool = new Dictionary<GameObject, Queue<GameObject>>();
        readonly Dictionary<GameObject, GameObject> owner = new Dictionary<GameObject, GameObject>();
        TrackConfig cfg; bool twoWay;

        public void Build(TrackConfig track, bool twoWayRoad)
        {
            Clear(); cfg = track; twoWay = twoWayRoad; originSegs = 0;
            ApplyLook(track);
            for (int i = -1; i < segmentsAhead; i++) slots.Add(Make(i));
        }

        void ApplyLook(TrackConfig t)
        {
            RenderSettings.skybox = t.skybox; RenderSettings.fog = true; RenderSettings.fogMode = FogMode.ExponentialSquared;
            RenderSettings.fogColor = t.fogColor; RenderSettings.fogDensity = t.fogDensity;
            var sun = RenderSettings.sun ?? FindObjectOfType<Light>();
            if (sun) { sun.color = t.sunColor; sun.intensity = t.sunIntensity; sun.transform.rotation = Quaternion.Euler(t.sunEuler); }
            DynamicGI.UpdateEnvironment();
        }

        Slot Make(int idx)
        {
            var s = new Slot { index = idx };
            var prefab = cfg.segmentPrefabs[Mathf.Abs(Hash(idx)) % cfg.segmentPrefabs.Length];
            s.segment = Take(prefab); s.segment.transform.position = new Vector3(0, 0, (idx - originSegs) * SegLen + SegLen * 0.5f);
            // deterministic modules (same cadence as the web build)
            GameObject mod = null;
            if (idx > 10 && idx % 29 == 14) mod = cfg.petrolStationPrefab;
            else if (idx > 8 && idx % 17 == 9) mod = cfg.challanGantryPrefab;
            else if (cfg.id == TrackId.Saddar && idx % 6 == 2) mod = cfg.archPrefab;
            else if (cfg.id != TrackId.Saddar && idx % 11 == 5) mod = cfg.overpassPrefab;
            else if (idx % 13 == 3) mod = cfg.infoGantryPrefab;
            if (mod)
            {
                s.moduleSrc = mod; s.module = Take(mod);
                s.module.transform.position = new Vector3(0, 0, (idx - originSegs) * SegLen + SegLen * 0.5f);
                if (mod == cfg.petrolStationPrefab) { var side = (idx / 29) % 2 == 0 ? -1 : 1; s.module.transform.localScale = new Vector3(side, 1, 1); }  // mirror left/right
                s.module.GetComponent<IRoadModule>()?.OnPlaced(idx, twoWay, cfg);
            }
            return s;
        }

        static int Hash(int i) { unchecked { int h = i * 73856093 ^ 0x5bd1e995; return h & 0x7fffffff; } }

        GameObject Take(GameObject prefab)
        {
            if (!pool.TryGetValue(prefab, out var q)) pool[prefab] = q = new Queue<GameObject>();
            GameObject go;
            if (q.Count > 0) { go = q.Dequeue(); go.SetActive(true); }
            else { go = Instantiate(prefab, transform); owner[go] = prefab; }
            return go;
        }
        void Give(GameObject go) { if (!go) return; go.SetActive(false); pool[owner[go]].Enqueue(go); }

        void Clear() { foreach (var s in slots) { Give(s.segment); Give(s.module); } slots.Clear(); }

        void Update()
        {
            if (cfg == null || !player) return;
            float pz = player.transform.position.z;
            while (slots.Count > 0 && (slots[0].index - originSegs) * SegLen + SegLen < pz - SegLen)
            {
                var old = slots[0]; slots.RemoveAt(0); Give(old.segment); Give(old.module);
                slots.Add(Make(slots[slots.Count - 1].index + 1));
            }
        }

                void OnEnable() => FloatingOrigin.Shifted += OnShift;
        void OnDisable() => FloatingOrigin.Shifted -= OnShift;
        // indices stay ABSOLUTE (module cadence is deterministic); world position = (index - originSegs) * SegLen
        void OnShift(float shift) { originSegs += Mathf.RoundToInt(shift / SegLen); }
        int originSegs;
    }

    /// <summary>Optional hook for modules that need the segment index / road direction when they are placed.</summary>
    public interface IRoadModule { void OnPlaced(int segmentIndex, bool twoWay, TrackConfig cfg); }
}
