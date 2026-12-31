using System.Collections.Generic;
using UnityEngine;

namespace BikeRacerChampion
{
    /// <summary>Three slots. Toolboxes (cardboard boxes on the road) add a random tool. Spikes / Oil / Decoy are dropped behind the player; Nitro is instant.</summary>
    public class ToolInventory : MonoBehaviour
    {
        public PoliceChaser police; public int capacity = 3;
        public GameObject spikesPrefab, oilPrefab, decoyPrefab;
        public readonly List<ToolKind> Slots = new List<ToolKind>(3);
        public event System.Action Changed;

        public void Clear() { Slots.Clear(); Changed?.Invoke(); }
        public bool Add(ToolKind k) { if (Slots.Count >= capacity) return false; Slots.Add(k); Changed?.Invoke(); return true; }

        public void UseFirst(MotorcycleController bike)
        {
            if (Slots.Count == 0) return; var k = Slots[0]; Slots.RemoveAt(0); Changed?.Invoke(); AudioManager.I?.Tool();
            Vector3 behind = bike.transform.position + new Vector3(0, 0, -6f);
            switch (k)
            {
                case ToolKind.Nitro: bike.AddNitro(45f); GameManager.I.ShowToast("NITRO REFILL", ToastKind.Good); break;
                case ToolKind.Spikes: Drop(spikesPrefab, behind, t => police.HitSpikes()); GameManager.I.ShowToast("SPIKES DEPLOYED", ToastKind.Good); break;
                case ToolKind.Oil: Drop(oilPrefab, behind, t => police.HitOil()); GameManager.I.ShowToast("OIL SLICK DROPPED", ToastKind.Good); break;
                case ToolKind.Decoy: Drop(decoyPrefab, behind, t => police.Decoy()); GameManager.I.ShowToast("DECOY BOX! The Dala chases it", ToastKind.Good); break;
            }
        }

        void Drop(GameObject prefab, Vector3 pos, System.Action<ToolTrap> onHit)
        {
            if (!prefab) { onHit(null); return; }
            var go = Instantiate(prefab, new Vector3(pos.x, 0, pos.z), Quaternion.identity); var t = go.GetComponent<ToolTrap>() ?? go.AddComponent<ToolTrap>();
            t.police = police; t.onHit = onHit; Destroy(go, 25f);
        }
    }

    /// <summary>A dropped trap: when the Dala's z passes it (and x overlaps) it triggers once.</summary>
    public class ToolTrap : MonoBehaviour
    {
        [HideInInspector] public PoliceChaser police; public System.Action<ToolTrap> onHit; bool used;
        void Update()
        {
            if (used || !police || !police.Active) return;
            var p = police.transform.position;
            if (Mathf.Abs(p.z - transform.position.z) < 2.2f && Mathf.Abs(p.x - transform.position.x) < 2.2f) { used = true; onHit?.Invoke(this); Destroy(gameObject, 1f); }
        }
    }

    /// <summary>Cardboard "mystery box" lying on the road (Escape Mode). Trigger collider; rides into it to collect.</summary>
    [RequireComponent(typeof(Collider))]
    public class ToolboxPickup : MonoBehaviour
    {
        public bool bob = true; float t0;
        void OnEnable() { t0 = Random.value * 6f; }
        void Update() { if (bob) transform.Rotate(0, 90f * Time.deltaTime, 0, Space.World); }
        void OnTriggerEnter(Collider other)
        {
            if (GameManager.I.Mode != GameMode.Escape || !other.TryGetComponent<MotorcycleController>(out _)) return;
            var kinds = new[] { ToolKind.Spikes, ToolKind.Oil, ToolKind.Decoy, ToolKind.Nitro };
            var k = kinds[Random.Range(0, kinds.Length)];
            if (GameManager.I.tools.Add(k)) { GameManager.I.ShowToast("Picked up: " + k, ToastKind.Good); AudioManager.I?.Pickup(); gameObject.SetActive(false); }
            else GameManager.I.ShowToast("Toolbox full (3)", ToastKind.Warn);
        }
    }
}
