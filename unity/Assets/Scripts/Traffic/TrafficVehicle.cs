using UnityEngine;

namespace BikeRacerChampion
{
    /// <summary>Pooled traffic actor. Pure transform movement (no physics) — collisions are resolved by TrafficManager with cheap box tests.</summary>
    public class TrafficVehicle : MonoBehaviour
    {
        public string kind = "hatch";
        public float halfLength = 2.0f, halfWidth = 0.9f;
        public Vector2 speedKmh = new Vector2(30, 55);
        public bool isBig;                       // bus / truck: gives a strong slipstream & blocks view
        public Renderer[] blinkersL, blinkersR; public Renderer[] brakeLights; public GameObject headlights;
        public Transform[] wheels; public float wheelRadius = 0.32f;
        public AudioClip hornClip;

        [HideInInspector] public int dir = 1;            // +1 same direction as the player, -1 oncoming
        [HideInInspector] public int lane;
        [HideInInspector] public float speed, desiredSpeed, targetX, fromX, laneChangeT, laneChangeCooldown, blinkT, hornCooldown;
        [HideInInspector] public int blink;               // -1 left, +1 right, 0 off
        [HideInInspector] public bool closeCallDone;
        [HideInInspector] public GameObject prefabKey;

        static readonly int EmissionId = Shader.PropertyToID("_EmissionColor");
        MaterialPropertyBlock mpb;

        public void ResetState() { closeCallDone = false; blink = 0; blinkT = 0; laneChangeT = 0; laneChangeCooldown = Random.Range(2f, 6f); hornCooldown = Random.Range(3f, 8f); SetBlink(0); SetBrake(false); }

        public void SpinWheels(float dt)
        {
            if (wheels == null) return; float deg = speed / wheelRadius * dt * Mathf.Rad2Deg;
            for (int i = 0; i < wheels.Length; i++) if (wheels[i]) wheels[i].Rotate(deg, 0, 0, Space.Self);
        }

        public void SetNight(bool on) { if (headlights) headlights.SetActive(on); }

        public void SetBlink(int b) { blink = b; if (b == 0) { Glow(blinkersL, false); Glow(blinkersR, false); } }
        public void TickBlink(float dt)
        {
            if (blink == 0) return; blinkT += dt; bool on = ((int)(blinkT * 3f)) % 2 == 0;
            Glow(blinkersL, blink < 0 && on); Glow(blinkersR, blink > 0 && on);
        }
        public void SetBrake(bool on) { Glow(brakeLights, on, new Color(1f, 0.05f, 0.02f) * 3f); }

        void Glow(Renderer[] rs, bool on, Color? c = null)
        {
            if (rs == null) return; mpb ??= new MaterialPropertyBlock();
            var col = on ? (c ?? new Color(1f, 0.6f, 0.05f) * 3f) : Color.black;
            foreach (var r in rs) { if (!r) continue; r.GetPropertyBlock(mpb); mpb.SetColor(EmissionId, col); r.SetPropertyBlock(mpb); }
        }
    }
}
