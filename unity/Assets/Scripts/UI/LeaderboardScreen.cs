using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace BikeRacerChampion
{
    /// <summary>Top-20 table: Rank, Nickname, Bike, Track, Mode, Score, Distance, Date. The player's own runs are highlighted; seeded rivals carry an "AI rival" tag.</summary>
    public class LeaderboardScreen : MonoBehaviour
    {
        public Transform rowParent; public LeaderboardRow rowPrefab; public Text creditText; public Toggle filterAll, filterChill, filterEscape; public Button back;
        readonly List<LeaderboardRow> rows = new List<LeaderboardRow>();
        GameMode? filter;

        void OnEnable()
        {
            if (creditText) creditText.text = Brand.Credit;
            filterAll.onValueChanged.AddListener(on => { if (on) { filter = null; Refresh(); } });
            filterChill.onValueChanged.AddListener(on => { if (on) { filter = GameMode.Chill; Refresh(); } });
            filterEscape.onValueChanged.AddListener(on => { if (on) { filter = GameMode.Escape; Refresh(); } });
            back.onClick.AddListener(() => gameObject.SetActive(false));
            Refresh();
        }
        void OnDisable() { filterAll.onValueChanged.RemoveAllListeners(); filterChill.onValueChanged.RemoveAllListeners(); filterEscape.onValueChanged.RemoveAllListeners(); back.onClick.RemoveAllListeners(); }

        void Refresh() => Leaderboard.Service.Top(Leaderboard.Max, filter, Show);

        void Show(List<LeaderboardEntry> list)
        {
            while (rows.Count < list.Count) rows.Add(Instantiate(rowPrefab, rowParent));
            string me = PlayerStore.HasProfile ? PlayerStore.Current.nickname : "";
            for (int i = 0; i < rows.Count; i++)
            {
                rows[i].gameObject.SetActive(i < list.Count); if (i >= list.Count) continue;
                var e = list[i]; bool mine = !e.rival && e.nickname == me;
                rows[i].Set(i + 1, e.nickname + (e.rival ? "  (AI rival)" : mine ? "  ★ YOU" : ""), BikeCatalog.Get(e.bike).displayName, e.track.ToString(), e.mode == GameMode.Escape ? "Escape" : "Chill",
                    e.score.ToString("N0"), e.distanceM >= 1000f ? (e.distanceM / 1000f).ToString("0.00") + " km" : Mathf.RoundToInt(e.distanceM) + " m", e.Date.ToString("dd MMM yyyy"), mine);
            }
        }
    }

    public class LeaderboardRow : MonoBehaviour
    {
        public Text rank, nick, bike, track, mode, score, distance, date; public Image background; public Color mineColor = new Color(1f, 0.75f, 0.1f, 0.25f);
        public void Set(int r, string n, string b, string t, string m, string s, string d, string dt, bool mine)
        { rank.text = r <= 3 ? new[] { "🥇", "🥈", "🥉" }[r - 1] : "#" + r; nick.text = n; bike.text = b; track.text = t; mode.text = m; score.text = s; distance.text = d; date.text = dt; if (background) background.color = mine ? mineColor : Color.clear; }
    }
}
