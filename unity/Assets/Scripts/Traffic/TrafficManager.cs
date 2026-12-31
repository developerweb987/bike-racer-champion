using System;
using System.Collections.Generic;
using UnityEngine;
using Random = UnityEngine.Random;

namespace BikeRacerChampion
{
    [Serializable]
    public class VehicleDef
    {
        public string name = "Hatchback";
        public TrafficVehicle prefab;
        [Range(0, 10)] public float weight = 3;
        public int poolSize = 8;
    }

    /// <summary>
    /// Object-pooled Karachi traffic: colourful minibuses with truck art, CNG rickshaws, hatchbacks, sedans, vans, loaders, bikes.
    /// • Zero allocations per frame (pre-instantiated pools, array-backed active list).
    /// • Same-direction cars follow a leader (adaptive speed), signal and change lanes; in two-way mode lanes 2–3 carry oncoming traffic.
    /// • Resolves crashes (box test), close calls (lateral gap while overlapping in z) and slipstream, and drives the radar/HUD list.
    /// </summary>
    public class TrafficManager : MonoBehaviour
    {
        public MotorcycleController player;
        public VehicleDef[] defs;
        public int lanes = 4; public float laneWidth = 3.6f;
        public float spawnAhead = 230f, despawnBehind = 40f, minSpawnGap = 16f;
        public float baseSpawnInterval = 0.85f;
        [Tooltip("Rows of cars appear faster the further you ride")] public AnimationCurve densityByKm = AnimationCurve.Linear(0, 1, 6, 1.7f);
        public int maxActive = 28;

        readonly Dictionary<TrafficVehicle, Queue<TrafficVehicle>> pools = new Dictionary<TrafficVehicle, Queue<TrafficVehicle>>();
        readonly List<TrafficVehicle> active = new List<TrafficVehicle>(48);
        float weightSum, spawnTimer; bool twoWay, running, night; float density = 1f; TrackConfig cfg;
        float PlayerZ => player.transform.position.z;
        public IReadOnlyList<TrafficVehicle> Active => active;

        void Awake()
        {
            foreach (var d in defs)
            {
                weightSum += d.weight; var q = new Queue<TrafficVehicle>(d.poolSize);
                for (int i = 0; i < d.poolSize; i++) { var v = Instantiate(d.prefab, transform); v.prefabKey = d.prefab.gameObject; v.gameObject.SetActive(false); q.Enqueue(v); }
                pools[d.prefab] = q;
            }
        }

        public void Begin(TrackConfig track, bool twoWayRoad)
        {
            End(); cfg = track; twoWay = twoWayRoad; running = true; night = track.night; density = track.trafficDensity; spawnTimer = 0.3f;
            for (float z = 40f; z < spawnAhead; z += 28f) TrySpawn(PlayerZ + z, true);   // seed the road
        }

        public void End() { running = false; for (int i = active.Count - 1; i >= 0; i--) Release(i); }

        bool LaneOncoming(int lane) => twoWay && lane >= lanes / 2;
        float LaneX(int lane) => (lane - (lanes - 1) * 0.5f) * laneWidth;

        TrafficVehicle Pick()
        {
            float r = Random.value * weightSum;
            for (int i = 0; i < defs.Length; i++) { float w = defs[i].weight * (cfg && cfg.vehicleBias != null && i < cfg.vehicleBias.Length ? cfg.vehicleBias[i] : 1f); r -= w; if (r <= 0) return Take(defs[i]); }
            return Take(defs[0]);
        }
        TrafficVehicle Take(VehicleDef d)
        {
            var q = pools[d.prefab];
            if (q.Count == 0) { if (active.Count > maxActive + 6) return null; var v = Instantiate(d.prefab, transform); v.prefabKey = d.prefab.gameObject; return v; }
            return q.Dequeue();
        }
        void Release(int i)
        {
            var v = active[i]; active.RemoveAt(i); v.gameObject.SetActive(false);
            foreach (var d in defs) if (d.prefab.gameObject == v.prefabKey) { pools[d.prefab].Enqueue(v); return; }
        }

        bool TrySpawn(float z, bool seeding = false)
        {
            if (active.Count >= maxActive) return false;
            int lane = Random.Range(0, lanes); int dir = LaneOncoming(lane) ? -1 : 1;
            // never spawn on top of someone
            for (int i = 0; i < active.Count; i++) { var o = active[i]; if (o.lane == lane && Mathf.Abs(o.transform.position.z - z) < minSpawnGap + o.halfLength * 2f) return false; }
            var v = Pick(); if (!v) return false;
            v.lane = lane; v.dir = dir; v.ResetState();
            v.desiredSpeed = Random.Range(v.speedKmh.x, v.speedKmh.y) / 3.6f * (dir < 0 ? 1.15f : 1f); v.speed = v.desiredSpeed;
            v.targetX = v.fromX = LaneX(lane);
            v.transform.SetPositionAndRotation(new Vector3(v.targetX, 0, z), Quaternion.Euler(0, dir < 0 ? 180f : 0f, 0));
            v.SetNight(night); v.gameObject.SetActive(true); active.Add(v); return true;
        }

        void Update()
        {
            if (!running || GameManager.I == null) return;
            var st = GameManager.I.State; if (st != GameState.Playing && st != GameState.Countdown) return;
            float dt = Time.deltaTime, pz = PlayerZ, px = player.X, pv = player.Speed;

            spawnTimer -= dt;
            if (spawnTimer <= 0f && st == GameState.Playing)
            {
                float km = GameManager.I.Run.distance / 1000f;
                spawnTimer = baseSpawnInterval / (density * densityByKm.Evaluate(km));
                TrySpawn(pz + spawnAhead + Random.Range(0f, 40f));
            }

            float draft = 0f;
            for (int i = active.Count - 1; i >= 0; i--)
            {
                var v = active[i]; var t = v.transform; float z = t.position.z;
                if (z < pz - despawnBehind || z > pz + spawnAhead + 120f) { Release(i); continue; }
                v.TickBlink(dt); v.SpinWheels(dt);

                if (v.dir > 0)
                {
                    // follow the leader in the same lane
                    float leaderGap = 999f; float leaderSpeed = v.desiredSpeed;
                    for (int j = 0; j < active.Count; j++)
                    {
                        if (j == i) continue; var o = active[j];
                        if (o.dir != 1 || o.lane != v.lane) continue;
                        float g = o.transform.position.z - z - o.halfLength - v.halfLength;
                        if (g > 0f && g < leaderGap) { leaderGap = g; leaderSpeed = o.speed; }
                    }
                    float safe = 6f + v.speed * 0.9f;
                    float tgt = leaderGap < safe ? Mathf.Min(v.desiredSpeed, leaderSpeed * Mathf.Clamp01(leaderGap / safe)) : v.desiredSpeed;
                    bool braking = tgt < v.speed - 0.3f; v.speed = Mathf.MoveTowards(v.speed, tgt, (braking ? 9f : 2.5f) * dt); v.SetBrake(braking);
                    // occasional lane change (signal first)
                    v.laneChangeCooldown -= dt;
                    if (v.laneChangeT <= 0f && v.laneChangeCooldown <= 0f) StartLaneChange(v, i);
                    if (v.laneChangeT > 0f)
                    {
                        v.laneChangeT -= dt; float k = 1f - Mathf.Clamp01(v.laneChangeT / 1.2f);
                        float x = Mathf.Lerp(v.fromX, v.targetX, Mathf.SmoothStep(0, 1, k));
                        t.position = new Vector3(x, 0, z); t.rotation = Quaternion.Euler(0, (v.targetX - v.fromX) * Mathf.Sin(k * Mathf.PI) * 2.5f, 0);
                        if (v.laneChangeT <= 0f) { v.SetBlink(0); t.rotation = Quaternion.identity; }
                    }
                    t.position += new Vector3(0, 0, (v.speed) * dt);
                    // vehicles move relative to the world; the player also moves +Z, so closing speed = pv - v.speed
                    if (v.isBigAhead(pz, px)) draft = Mathf.Max(draft, DraftFactor(v, pz, px));
                }
                else t.position += new Vector3(0, 0, -v.speed * dt);

                // yield horn
                v.hornCooldown -= dt;
                if (v.dir > 0 && v.hornCooldown <= 0f && z < pz && z > pz - 14f && Mathf.Abs(t.position.x - px) < 1.5f && pv > v.speed + 6f) { AudioManager.I?.TrafficHorn(); v.hornCooldown = Random.Range(5f, 10f); }

                if (player.Alive && st == GameState.Playing) Resolve(v, pz, px);
            }
            player.Draft = Mathf.Lerp(player.Draft, player.Speed > 12f ? draft : 0f, 1f - Mathf.Exp(-3f * dt));
        }

        void StartLaneChange(TrafficVehicle v, int idx)
        {
            v.laneChangeCooldown = Random.Range(4f, 9f);
            int dirL = Random.value < 0.5f ? -1 : 1; int nl = v.lane + dirL;
            if (nl < 0 || nl >= lanes || LaneOncoming(nl)) return;
            float z = v.transform.position.z;
            for (int j = 0; j < active.Count; j++) { var o = active[j]; if (o == v || o.lane != nl) continue; if (Mathf.Abs(o.transform.position.z - z) < 14f) return; }
            if (Mathf.Abs(PlayerZ - z) < 14f && Mathf.Abs(LaneX(nl) - player.X) < 2.2f) return;   // don't cut into the player
            v.SetBlink(dirL); v.fromX = v.transform.position.x; v.targetX = LaneX(nl); v.lane = nl; v.laneChangeT = 1.2f;
        }

        static float DraftFactor(TrafficVehicle v, float pz, float px)
        {
            float gap = v.transform.position.z - pz - v.halfLength; if (gap < 3f || gap > 24f || Mathf.Abs(v.transform.position.x - px) > 1.5f) return 0f;
            return (1f - (gap - 3f) / 21f) * (v.isBig ? 1f : 0.55f);
        }

        void Resolve(TrafficVehicle v, float pz, float px)
        {
            var p = v.transform.position; float dz = Mathf.Abs(p.z - pz), dx = Mathf.Abs(p.x - px);
            float hitZ = v.halfLength + 0.9f, hitX = v.halfWidth + 0.32f;
            if (dz < hitZ && dx < hitX) { player.Crash(); return; }
            if (!v.closeCallDone && dz < v.halfLength + 0.6f && dx < v.halfWidth + 1.0f)
            {
                v.closeCallDone = true;
                GameManager.I.CloseCall(v.dir < 0 ? 1.6f : 1f, v.kind);
                if (dx < hitX + 0.12f)                                           // paint-trading graze
                { player.Shake = 0.6f; player.Speed *= 0.98f; AudioManager.I?.Scrape(); GameManager.I.ShowToast("GRAZE!", ToastKind.Warn); }
            }
        }
    }

    static class TrafficVehicleExt
    {
        public static bool isBigAhead(this TrafficVehicle v, float pz, float px) => v.transform.position.z > pz && Mathf.Abs(v.transform.position.x - px) < 1.6f;
    }
}
