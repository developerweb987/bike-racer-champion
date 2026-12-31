using UnityEngine;
using UnityEngine.UI;

namespace BikeRacerChampion
{
    /// <summary>Post-run paperwork: Accident / Breakdown report (crash, fuel) or Sindh Police Challan (busted). Nickname is stamped as Rider / Accused; "Game by HA Khan" on the stamp.</summary>
    public class ReportScreen : MonoBehaviour
    {
        public GameObject root; public Text title, body, stamp, newBest, credit; public Button again, menu, share;

        void Start() { GameManager.I.RunEnded += Show; root.SetActive(false); again.onClick.AddListener(() => { root.SetActive(false); var p = PlayerStore.Current; GameManager.I.StartRun(p.selectedMode, p.selectedTrack); }); menu.onClick.AddListener(() => { root.SetActive(false); GameManager.I.QuitToMenu(); }); share.onClick.AddListener(Share); }

        void Show(RunSummary s)
        {
            var r = s.stats; root.SetActive(true); bool busted = r.cause == RunEndCause.Busted;
            title.text = busted ? "SINDH POLICE — CHALLAN" : r.cause == RunEndCause.OutOfFuel ? "BREAKDOWN REPORT" : "ACCIDENT REPORT";
            string who = busted ? "Accused" : "Rider";
            body.text = $"{who}: {s.nickname}\nBike: {BikeCatalog.Get(s.bike).displayName}\nLocation: {s.track}\nMode: {s.mode}\nScore: {r.Score:N0}\nDistance: {r.distance:N0} m\nTop speed: {r.topSpeedKmh:0} km/h\nClose calls: {r.closeCalls}   Best x{r.bestMult}\nE-Challans: {r.challans}   Escapes: {r.escapes}\nPKR earned: +Rs {r.earnedPkr:N0}";
            stamp.text = $"{Brand.Title.ToUpper()} — {Brand.Credit.ToUpper()}"; newBest.gameObject.SetActive(r.newBest); if (credit) credit.text = Brand.Credit;
        }

        void Share()
        {
            var s = GameManager.I.LastRun; if (s == null) return;
            GUIUtility.systemCopyBuffer = $"{s.nickname} scored {s.stats.Score:N0} in {Brand.Title} ({s.mode}, {s.track})! {Brand.Slogan} — {Brand.Credit}";
            GameManager.I.ShowToast("Score copied to clipboard", ToastKind.Good);
        }
    }
}
