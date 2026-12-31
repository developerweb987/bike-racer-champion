using UnityEngine;

namespace BikeRacerChampion
{
    /// <summary>Immutable per-bike tuning. Upgrades are applied on top by <see cref="BikeCatalog.Build"/>.</summary>
    public struct BikeSpec
    {
        public BikeId id; public string displayName; public int price;
        public float massKg;
        public float topSpeedKmh;       // CD70 ~95, CG125 ~125, GS150 up to 170
        public float accel;             // m/s^2 at low speed
        public float brake;             // m/s^2
        public float handling;          // lateral responsiveness multiplier
        public float fuelEconomy;       // consumption multiplier (lower = thriftier)
        public float tankLitres;        // "fuel cap" scaling
        public float nitroCap;
        public float wheelieTorque;     // how eagerly the front lifts
        public float comHeight;         // centre-of-mass height (m)  -> wheelie balance
        public float wheelBase;         // m
        public float exhaustLoudness;   // 0..1  (CG125 'signature thump')
        public float engineBasePitch;   // audio
        public int   gears;
        public float TopSpeedMs => topSpeedKmh / 3.6f;
    }

    public static class BikeCatalog
    {
        public static readonly string[] ColorNames = { "Racing Red", "Jet Black", "Midnight Blue", "Silver", "Forest Green" };
        public static readonly Color[] Colors =
        {
            new Color(0.78f, 0.08f, 0.10f), new Color(0.05f, 0.05f, 0.06f), new Color(0.06f, 0.12f, 0.42f),
            new Color(0.62f, 0.64f, 0.68f), new Color(0.06f, 0.36f, 0.18f),
        };

        static readonly BikeSpec[] Base =
        {
            new BikeSpec { id = BikeId.CD70,  displayName = "CD 70",  price = 0,     massKg = 95,  topSpeedKmh = 95,  accel = 6.0f, brake = 9.0f,  handling = 1.25f, fuelEconomy = 0.70f, tankLitres = 9,  nitroCap = 80,  wheelieTorque = 0.55f, comHeight = 0.62f, wheelBase = 1.18f, exhaustLoudness = 0.30f, engineBasePitch = 1.25f, gears = 4 },
            new BikeSpec { id = BikeId.CG125, displayName = "CG 125", price = 15000, massKg = 112, topSpeedKmh = 125, accel = 7.4f, brake = 9.5f,  handling = 1.00f, fuelEconomy = 0.95f, tankLitres = 10, nitroCap = 100, wheelieTorque = 1.00f, comHeight = 0.66f, wheelBase = 1.28f, exhaustLoudness = 1.00f, engineBasePitch = 0.95f, gears = 5 },
            new BikeSpec { id = BikeId.GS150, displayName = "150cc Street Racer", price = 40000, massKg = 138, topSpeedKmh = 170, accel = 8.6f, brake = 12.5f, handling = 0.88f, fuelEconomy = 1.25f, tankLitres = 12, nitroCap = 120, wheelieTorque = 0.80f, comHeight = 0.70f, wheelBase = 1.36f, exhaustLoudness = 0.65f, engineBasePitch = 0.80f, gears = 6 },
        };

        public static BikeSpec Get(BikeId id) => Base[(int)id];

        /// <summary>Applies the four upgrade levels (0-5) from the save.</summary>
        public static BikeSpec Build(BikeId id, BikeSave save)
        {
            var s = Get(id);
            if (save == null) return s;
            s.topSpeedKmh *= 1f + 0.035f * save.engine;
            s.accel       *= 1f + 0.05f  * save.engine;
            s.brake       *= 1f + 0.04f  * save.tires;
            s.handling    *= 1f + 0.04f  * save.tires;
            s.tankLitres  *= 1f + 0.10f  * save.tank;
            s.nitroCap    *= 1f + 0.08f  * save.tank;
            s.exhaustLoudness = Mathf.Min(1.4f, s.exhaustLoudness + 0.08f * save.exhaust);
            s.accel       *= 1f + 0.02f  * save.exhaust;
            return s;
        }

        public static int UpgradeCost(int level) => 900 + level * level * 450;
    }
}
