using System;
using System.Collections.Generic;
using UnityEngine;

namespace BikeRacerChampion
{
    [Serializable] public class BikeSave { public bool owned; public int colorIndex; public int engine, exhaust, tires, tank; }

    /// <summary>One rider's persistent career. Everything is stored per nickname.</summary>
    [Serializable]
    public class PlayerProfile
    {
        public string nickname = "";
        public int pkr = 500;
        public int bestChill, bestEscape;
        public float topSpeedKmh, longestRunM, totalDistanceM;
        public int bestMultiplier = 1, escapes, challans, totalRuns;
        public BikeId selectedBike = BikeId.CD70;
        public TrackId selectedTrack = TrackId.ShahraheFaisal;
        public GameMode selectedMode = GameMode.Chill;
        public BikeSave[] bikes = { new BikeSave { owned = true }, new BikeSave(), new BikeSave() };
        public bool countdownEnabled = true;
        public float volMaster = 0.8f, volEngine = 0.8f, volRadio = 0.5f;
        public BikeSave Bike(BikeId id) => bikes[(int)id];
    }

    [Serializable] class RiderIndex { public string active = ""; public List<string> riders = new List<string>(); }

    /// <summary>PlayerPrefs-backed multi-rider store (works unchanged in WebGL: IndexedDB persists PlayerPrefs).</summary>
    public static class PlayerStore
    {
        public const int NameMax = 16;
        const string IndexKey = "BRC_index_v1", ProfilePrefix = "BRC_profile_v1_";
        static RiderIndex index;
        static PlayerProfile current;
        public static event Action ProfileChanged;

        static void EnsureLoaded()
        {
            if (index != null) return;
            var raw = PlayerPrefs.GetString(IndexKey, "");
            index = string.IsNullOrEmpty(raw) ? new RiderIndex() : (JsonUtility.FromJson<RiderIndex>(raw) ?? new RiderIndex());
            if (index.riders == null) index.riders = new List<string>();
            if (!string.IsNullOrEmpty(index.active)) current = LoadProfile(index.active);
        }

        static PlayerProfile LoadProfile(string name)
        {
            var json = PlayerPrefs.GetString(ProfilePrefix + name, "");
            var p = string.IsNullOrEmpty(json) ? new PlayerProfile { nickname = name } : JsonUtility.FromJson<PlayerProfile>(json);
            if (p.bikes == null || p.bikes.Length != 3) p.bikes = new[] { new BikeSave { owned = true }, new BikeSave(), new BikeSave() };
            p.nickname = name; return p;
        }

        public static bool HasProfile { get { EnsureLoaded(); return current != null; } }
        public static PlayerProfile Current { get { EnsureLoaded(); return current ?? (current = new PlayerProfile { nickname = "Rider" }); } }
        public static IReadOnlyList<string> Riders { get { EnsureLoaded(); return index.riders; } }

        /// <summary>Returns null when valid, otherwise a user-facing message.</summary>
        public static string Validate(string raw)
        {
            var n = Normalize(raw);
            if (n.Length == 0) return "Please enter a rider name";
            if (n.Length > NameMax) return $"Max {NameMax} characters";
            foreach (char c in n) if (!(char.IsLetterOrDigit(c) || c == ' ' || c == '_' || c == '-' || c == '.' || c == '\'')) return "Letters, numbers, space . _ - ' only";
            return null;
        }
        public static string Normalize(string raw) => string.Join(" ", (raw ?? "").Trim().Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries));

        /// <summary>Create the rider or switch to an existing one (case-insensitive).</summary>
        public static string SignIn(string raw)
        {
            EnsureLoaded();
            var err = Validate(raw); if (err != null) return err;
            var n = Normalize(raw);
            var existing = index.riders.Find(r => string.Equals(r, n, StringComparison.OrdinalIgnoreCase));
            if (existing != null) n = existing; else index.riders.Add(n);
            index.active = n; current = LoadProfile(n);
            SaveAll(); ProfileChanged?.Invoke(); return null;
        }

        public static void Save() { EnsureLoaded(); SaveAll(); }
        static void SaveAll()
        {
            if (current != null) PlayerPrefs.SetString(ProfilePrefix + current.nickname, JsonUtility.ToJson(current));
            PlayerPrefs.SetString(IndexKey, JsonUtility.ToJson(index));
            PlayerPrefs.Save();
        }

        // ---------- shop helpers ----------
        public static bool BuyBike(BikeId id)
        {
            var p = Current; var spec = BikeCatalog.Get(id);
            if (p.Bike(id).owned || p.pkr < spec.price) return false;
            p.pkr -= spec.price; p.Bike(id).owned = true; Save(); return true;
        }
        public static bool BuyUpgrade(BikeId id, string key)
        {
            var b = Current.Bike(id);
            int lvl = key == "engine" ? b.engine : key == "exhaust" ? b.exhaust : key == "tires" ? b.tires : b.tank;
            if (lvl >= 5) return false;
            int cost = BikeCatalog.UpgradeCost(lvl); if (Current.pkr < cost) return false;
            Current.pkr -= cost;
            switch (key) { case "engine": b.engine++; break; case "exhaust": b.exhaust++; break; case "tires": b.tires++; break; default: b.tank++; break; }
            Save(); return true;
        }
    }
}
