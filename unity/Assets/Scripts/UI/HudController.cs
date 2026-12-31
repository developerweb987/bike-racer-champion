using UnityEngine;
using UnityEngine.UI;

namespace BikeRacerChampion
{
    /// <summary>
    /// Pro HUD. Text/fill updates are throttled to ~12 Hz (the 3D loop never waits on the canvas); the shift-light and radar run every frame because they are cheap.
    /// Shows rider nickname, km/h, gear, RPM arc + shift light, fuel, nitro, score, multiplier, PKR, 1 km splits, wanted stars + police gap, and a radar.
    /// </summary>
    public class HudController : MonoBehaviour
    {
        public Text nick, speed, gear, score, mult, pkr, distance, toast, wantedGap, split, countdown, credit;
        public Image rpmFill, fuelFill, nitroFill, multTimerFill, vignette; public Image[] shiftLights; public GameObject wantedPanel;
        public RectTransform radar; public RectTransform radarDotPrefab; public int radarDots = 24;
        public Image[] toolSlots; public float updateHz = 12f;
        public GameObject flashOverlay;

        MotorcycleController bike; GameManager gm; float next; float toastT; int lastKm; RectTransform[] dots;
        static readonly Color[] ToastCols = { Color.white, new Color(.4f, 1f, .6f), new Color(1f, .8f, .2f), new Color(1f, .35f, .35f) };

        void Start()
        {
            gm = GameManager.I; bike = gm.player; if (credit) credit.text = Brand.Credit;
            gm.Toast += (m, k) => { toast.text = m; toast.color = ToastCols[(int)k]; toastT = 2.2f; };
            gm.CountdownTick += n => countdown.text = n > 0 ? n.ToString() : "GO!";
            gm.ChallanFlash += () => StartCoroutine(Flash());
            dots = new RectTransform[radarDots];
            for (int i = 0; i < radarDots; i++) { dots[i] = Instantiate(radarDotPrefab, radar); dots[i].gameObject.SetActive(false); }
        }
        System.Collections.IEnumerator Flash() { flashOverlay.SetActive(true); yield return new WaitForSeconds(0.2f); flashOverlay.SetActive(false); }

        void Update()
        {
            if (gm.State != GameState.Playing && gm.State != GameState.Countdown) return;
            float sp = Mathf.Clamp01(bike.Speed / Mathf.Max(1f, bike.Spec.TopSpeedMs));
            // per-frame, allocation-free
            vignette.color = new Color(0, 0, 0, 0.1f + sp * 0.35f);
            for (int i = 0; i < shiftLights.Length; i++) { bool on = bike.Rpm01 > 0.62f + i * 0.05f; shiftLights[i].enabled = on && (bike.Rpm01 < 0.94f || ((int)(Time.time * 12f) & 1) == 0); }
            toastT -= Time.deltaTime; if (toastT <= 0f) toast.text = "";
            if (Time.unscaledTime < next) return; next = Time.unscaledTime + 1f / updateHz;

            var r = gm.Run; nick.text = PlayerStore.Current.nickname;
            speed.text = Mathf.RoundToInt(bike.SpeedKmh).ToString(); gear.text = bike.SpeedKmh < 2f ? "N" : bike.Gear.ToString();
            score.text = r.Score.ToString("N0"); mult.text = "x" + r.mult; multTimerFill.fillAmount = r.mult > 1 ? Mathf.Clamp01(r.multTimer / gm.multWindow) : 0f;
            pkr.text = "Rs " + (PlayerStore.Current.pkr + r.earnedPkr).ToString("N0"); distance.text = r.distance >= 1000f ? (r.distance / 1000f).ToString("0.00") + " km" : Mathf.RoundToInt(r.distance) + " m";
            rpmFill.fillAmount = bike.Rpm01; fuelFill.fillAmount = bike.Fuel / 100f; nitroFill.fillAmount = bike.Nitro / Mathf.Max(1f, bike.Spec.nitroCap);
            fuelFill.color = bike.Fuel < 22f ? Color.red : Color.green;
            if (wantedPanel) { wantedPanel.SetActive(gm.Mode == GameMode.Escape); if (gm.Mode == GameMode.Escape) wantedGap.text = new string('★', r.wanted) + "  Dala " + Mathf.RoundToInt(gm.police.Gap) + " m"; }
            int km = Mathf.FloorToInt(r.distance / 1000f); if (km > lastKm) { lastKm = km; split.text = $"KM {km} · {Mathf.FloorToInt(r.time / 60)}:{Mathf.FloorToInt(r.time % 60):00}"; }
            if (gm.State == GameState.Playing && countdown.text == "GO!" && r.time > 0.8f) countdown.text = "";
            UpdateRadar();
        }

        void UpdateRadar()
        {
            int n = 0; var list = gm.traffic.Active; float pz = bike.transform.position.z; Vector2 half = radar.rect.size * 0.5f;
            for (int i = 0; i < list.Count && n < radarDots - 1; i++)
            {
                var v = list[i]; float dz = v.transform.position.z - pz; if (dz < -20f || dz > 90f) continue;
                dots[n].gameObject.SetActive(true); dots[n].anchoredPosition = new Vector2((v.transform.position.x - bike.X) / 8f * half.x, (dz / 90f) * half.y * 2f - half.y + 18f);
                dots[n].GetComponent<Graphic>().color = v.dir < 0 ? new Color(1f, .6f, .2f) : new Color(.7f, .8f, .9f); n++;
            }
            if (gm.Mode == GameMode.Escape && gm.police.Active) { dots[n].gameObject.SetActive(true); dots[n].anchoredPosition = new Vector2((gm.police.x - bike.X) / 8f * half.x, -gm.police.Gap / 90f * half.y * 2f - half.y + 18f); dots[n].GetComponent<Graphic>().color = Color.red; n++; }
            for (; n < radarDots; n++) dots[n].gameObject.SetActive(false);
        }
    }
}
