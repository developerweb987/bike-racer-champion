using UnityEngine;
using UnityEngine.UI;

namespace BikeRacerChampion
{
    /// <summary>Splash ▸ (first launch: Nickname) ▸ Main Menu. Wires screens to GameManager state. "Game by HA Khan" appears on splash, menu footer, leaderboard and reports.</summary>
    public class MenuController : MonoBehaviour
    {
        public GameObject splash, menu, hud, nicknameScreen, leaderboardScreen, touchControls;
        public Text titleText, sloganText, riderText, pkrText, creditFooter, splashCredit, bestText;
        public Button chill, escape, leaderboardBtn, switchRider, twoWayToggleBtn, bikeNext, bikePrev, trackNext, trackPrev, bikeBuy; public Text twoWayLabel, bikeLabel, trackLabel;
        bool splashDone;

        void Start()
        {
            titleText.text = Brand.Title.ToUpper(); sloganText.text = Brand.Slogan; creditFooter.text = Brand.Credit; splashCredit.text = Brand.DevCredit;
            GameManager.I.StateChanged += OnState;
            chill.onClick.AddListener(() => Play(GameMode.Chill)); escape.onClick.AddListener(() => Play(GameMode.Escape));
            leaderboardBtn.onClick.AddListener(() => leaderboardScreen.SetActive(true));
            switchRider.onClick.AddListener(() => { nicknameScreen.GetComponent<NicknameScreen>().firstRun = false; nicknameScreen.SetActive(true); });
            twoWayToggleBtn.onClick.AddListener(() => { GameManager.I.TwoWay = !GameManager.I.TwoWay; Refresh(); });
            bikeNext.onClick.AddListener(() => CycleBike(1)); bikePrev.onClick.AddListener(() => CycleBike(-1));
            trackNext.onClick.AddListener(() => CycleTrack(1)); trackPrev.onClick.AddListener(() => CycleTrack(-1));
            PlayerStore.ProfileChanged += Refresh;
            touchControls.SetActive(Application.isMobilePlatform || Input.touchSupported);
            splash.SetActive(true); menu.SetActive(false); hud.SetActive(false); nicknameScreen.SetActive(false); leaderboardScreen.SetActive(false);
        }

        void Update()
        {
            if (!splashDone && splash.activeSelf && (Input.anyKeyDown || Input.touchCount > 0))
            {   // first gesture also unlocks WebAudio
                splashDone = true; AudioManager.I?.Unlock(); AudioManager.I?.Click(); splash.SetActive(false);
                if (!PlayerStore.HasProfile) { nicknameScreen.GetComponent<NicknameScreen>().firstRun = true; nicknameScreen.SetActive(true); } else { menu.SetActive(true); Refresh(); }
            }
        }

        void OnState(GameState s)
        {
            if (!splashDone) return;
            menu.SetActive(s == GameState.Menu); hud.SetActive(s == GameState.Playing || s == GameState.Countdown || s == GameState.Paused);
            if (s == GameState.Menu) Refresh();
        }

        void Play(GameMode m) { AudioManager.I?.Click(); var p = PlayerStore.Current; GameManager.I.StartRun(m, p.selectedTrack); }

        void CycleBike(int d)
        {
            var p = PlayerStore.Current; int n = ((int)p.selectedBike + d + 3) % 3; var id = (BikeId)n;
            if (!p.Bike(id).owned) { if (PlayerStore.BuyBike(id)) GameManager.I.ShowToast("Bought " + BikeCatalog.Get(id).displayName, ToastKind.Good); else { GameManager.I.ShowToast($"Need Rs {BikeCatalog.Get(id).price:N0} for the {BikeCatalog.Get(id).displayName}", ToastKind.Warn); Refresh(); return; } }
            p.selectedBike = id; PlayerStore.Save(); Refresh();
        }
        void CycleTrack(int d) { var p = PlayerStore.Current; p.selectedTrack = (TrackId)(((int)p.selectedTrack + d + 4) % 4); PlayerStore.Save(); Refresh(); }

        void Refresh()
        {
            if (!PlayerStore.HasProfile) return; var p = PlayerStore.Current;
            riderText.text = "👤 " + p.nickname; pkrText.text = "Rs " + p.pkr.ToString("N0");
            bestText.text = $"Best  Chill {p.bestChill:N0}  ·  Escape {p.bestEscape:N0}";
            twoWayLabel.text = GameManager.I.TwoWay ? "Two-way road" : "One-way road";
            var spec = BikeCatalog.Get(p.selectedBike); bikeLabel.text = spec.displayName + (p.Bike(p.selectedBike).owned ? "" : $"  (Rs {spec.price:N0})");
            trackLabel.text = p.selectedTrack.ToString();
        }
    }
}
