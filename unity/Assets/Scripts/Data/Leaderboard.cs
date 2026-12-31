using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace BikeRacerChampion
{
    [Serializable]
    public class LeaderboardEntry
    {
        public string id, nickname;
        public BikeId bike; public TrackId track; public GameMode mode;
        public int score; public float distanceM; public long utcTicks;
        public bool rival;   // pre-seeded placeholder rows
        public DateTime Date => new DateTime(utcTicks, DateTimeKind.Utc).ToLocalTime();
    }

    /// <summary>
    /// UI/game talk only to this interface, so an online board (Firebase / Supabase / PlayFab) can replace
    /// <see cref="Leaderboard.Service"/> without touching anything else. Callbacks keep it async-friendly (WebGL is single-threaded).
    /// </summary>
    public interface ILeaderboardService
    {
        void Submit(LeaderboardEntry entry, Action<LeaderboardEntry> done = null);
        void Top(int count, GameMode? mode, Action<List<LeaderboardEntry>> done);
    }

    public static class Leaderboard
    {
        public static ILeaderboardService Service = new LocalLeaderboard();
        public const int Max = 20;
    }

    [Serializable] class LbFile { public List<LeaderboardEntry> items = new List<LeaderboardEntry>(); }

    /// <summary>Top-20 local runs in PlayerPrefs. Fun Karachi rivals are seeded only when the board is empty and are easy to beat.</summary>
    public class LocalLeaderboard : ILeaderboardService
    {
        const string Key = "BRC_leaderboard_v1";

        static readonly (string n, BikeId b, TrackId t, GameMode m, int s, float d)[] Rivals =
        {
            ("Rickshaw Raja", BikeId.CD70, TrackId.Saddar, GameMode.Chill, 14200, 3100f),
            ("Dala Dodger", BikeId.CG125, TrackId.ShahraheFaisal, GameMode.Escape, 11800, 2650f),
            ("Clifton Kid", BikeId.GS150, TrackId.DHA, GameMode.Chill, 9600, 2300f),
            ("Chai Wala Zain", BikeId.CD70, TrackId.AirportRoad, GameMode.Chill, 7400, 1900f),
            ("Lyari Lightning", BikeId.CG125, TrackId.Saddar, GameMode.Escape, 5200, 1400f),
            ("Burger Bilal", BikeId.CD70, TrackId.ShahraheFaisal, GameMode.Chill, 3300, 1000f),
            ("Challan Chacha", BikeId.CD70, TrackId.DHA, GameMode.Chill, 1800, 640f),
        };

        LbFile Read()
        {
            var json = PlayerPrefs.GetString(Key, "");
            var f = string.IsNullOrEmpty(json) ? null : JsonUtility.FromJson<LbFile>(json);
            if (f != null && f.items != null && f.items.Count > 0) return f;
            f = new LbFile(); long now = DateTime.UtcNow.Ticks;
            for (int i = 0; i < Rivals.Length; i++)
            {
                var r = Rivals[i];
                f.items.Add(new LeaderboardEntry { id = "rival-" + i, nickname = r.n, bike = r.b, track = r.t, mode = r.m, score = r.s, distanceM = r.d, rival = true, utcTicks = now - TimeSpan.FromDays(i + 2).Ticks });
            }
            Write(f); return f;
        }
        static void Write(LbFile f) { PlayerPrefs.SetString(Key, JsonUtility.ToJson(f)); PlayerPrefs.Save(); }

        public void Submit(LeaderboardEntry e, Action<LeaderboardEntry> done = null)
        {
            var f = Read();
            e.id = e.utcTicks + "-" + UnityEngine.Random.Range(0, 99999);
            f.items.Add(e);
            f.items = f.items.OrderByDescending(x => x.score).Take(Leaderboard.Max).ToList();
            Write(f); done?.Invoke(e);
        }

        public void Top(int count, GameMode? mode, Action<List<LeaderboardEntry>> done)
        {
            IEnumerable<LeaderboardEntry> q = Read().items.OrderByDescending(x => x.score);
            if (mode.HasValue) q = q.Where(x => x.mode == mode.Value);
            done?.Invoke(q.Take(count).ToList());
        }
    }
}
