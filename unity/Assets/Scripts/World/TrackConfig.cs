using UnityEngine;

namespace BikeRacerChampion
{
    /// <summary>One ScriptableObject per Karachi road: Create ▸ BikeRacer ▸ Track.</summary>
    [CreateAssetMenu(menuName = "BikeRacer/Track", fileName = "Track_")]
    public class TrackConfig : ScriptableObject
    {
        public TrackId id; public string title = "Shahrah-e-Faisal"; [TextArea] public string blurb;
        [Header("Streaming")]
        public GameObject[] segmentPrefabs;        // 40 m road+building+palm+lamp chunks (variants)
        public GameObject challanGantryPrefab;      // green gantry w/ E-Challan cameras (modules/ChallanGantry)
        public GameObject infoGantryPrefab;         // "SHAHRAH-E-FAISAL / AIRPORT / SADDAR / DHA"
        public GameObject petrolStationPrefab;      // PetrolStation (lane zone + canopy)
        public GameObject overpassPrefab;           // flyover (not used on Saddar)
        public GameObject archPrefab;               // Saddar heritage arch
        [Header("Look")]
        public Material skybox; public Color fogColor = new Color(0.75f, 0.62f, 0.5f); [Range(0, 0.02f)] public float fogDensity = 0.0025f;
        public Color sunColor = new Color(1f, 0.72f, 0.45f); public Vector3 sunEuler = new Vector3(18f, -30f, 0f); public float sunIntensity = 2.2f;
        public bool night; [Range(0, 1)] public float streetLamps = 0.5f;
        public Material wetRoadMaterial, dryRoadMaterial;
        [Header("Gameplay")]
        [Range(0.3f, 2f)] public float trafficDensity = 1f;
        public float[] vehicleBias = { 1, 1, 1, 1, 1, 1 };   // matches TrafficManager.defs order
        public string[] gantryTexts = { "SHAHRAH-E-FAISAL", "AIRPORT", "SADDAR", "DHA" };
    }
}
