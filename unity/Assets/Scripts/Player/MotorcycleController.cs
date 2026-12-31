using System;
using UnityEngine;

namespace BikeRacerChampion
{
    /// <summary>
    /// Arcade-realistic motorcycle model. The bike travels +Z in world space (FloatingOrigin keeps coordinates small).
    ///  • Longitudinal: torque-curve engine, quadratic drag, rolling resistance, front-biased braking, gear/RPM simulation.
    ///  • Lateral: exponentially smoothed lane weaving (instant response, crisp auto-centre) with a speed-dependent limit.
    ///  • Lean: derived from lateral acceleration (tan φ = a_y / g) so the bike banks like a real one.
    ///  • Wheelie: pitch ODE — engine/pull torque vs gravity restoring torque whose lever arm shrinks as the rider shifts the COM back.
    ///  • Suspension: spring–damper for squat / nose-dive / bump response (visual + rattle).
    /// All hot-path code is allocation free.
    /// </summary>
    [RequireComponent(typeof(Rigidbody))]
    public class MotorcycleController : MonoBehaviour
    {
        [Header("Rig (assign in prefab)")]
        public Transform leanPivot;      // rolls (Z)
        public Transform pitchPivot;     // pitches (X) around the REAR contact patch for wheelies
        public Transform frontWheel, rearWheel, handlebars;
        public float wheelRadius = 0.32f;
        public Transform exhaustFlashPoint;
        public ParticleSystem sparks, backfire, nitroFlame, dust;

        [Header("World")]
        public float laneWidth = 3.6f, roadHalf = 7.2f, clampX = 8.55f;

        // ---------- runtime state (read by HUD / camera / audio / rider animator) ----------
        public BikeSpec Spec { get; private set; }
        public float Speed;                        // m/s
        public float SpeedKmh => Speed * 3.6f;
        public float X, LateralVel, Lean, Yaw;     // metres, m/s, radians, radians
        public float WheelieAngle, WheelieVel;     // radians
        public float Fuel = 100f, Nitro = 55f;     // percent
        public bool NitroActive, Braking, WheelieActive;
        public float Rpm01; public int Gear = 1;
        public float Suspension;                   // + = squat / - = dive (visual)
        public float Draft;                        // slipstream 0..1 (set by TrafficManager)
        public float SlipTimer; public float SlipDir;
        public float Shake;                        // 0..1 camera shake request
        public bool Alive => alive;

        public event Action<int> GearShifted;
        public event Action<float> WheelieStyle;   // style points this frame
        public event Action<HazardType> HazardHit;
        public event Action Crashed;

        Rigidbody rb; bool alive; float prevVx; float wheelSpin; float comShift; float tumbleT;
        const float G = 9.81f;

        void Awake()
        {
            rb = GetComponent<Rigidbody>(); rb.isKinematic = true; rb.useGravity = false; rb.interpolation = RigidbodyInterpolation.Interpolate;
        }

        public void ResetForRun(BikeSpec spec, float startX)
        {
            Spec = spec; alive = true;
            X = startX; LateralVel = 0; Lean = 0; Yaw = 0; WheelieAngle = 0; WheelieVel = 0; Speed = 9f; Fuel = 100f; Nitro = Mathf.Min(55f, spec.nitroCap);
            NitroActive = false; SlipTimer = 0; Suspension = 0; Shake = 0; tumbleT = 0; Gear = 1; Rpm01 = 0.2f; comShift = 0; Draft = 0;
            var p = transform.position; transform.SetPositionAndRotation(new Vector3(X, 0, p.z), Quaternion.identity);
            if (leanPivot) leanPivot.localRotation = Quaternion.identity; if (pitchPivot) pitchPivot.localRotation = Quaternion.identity;
        }

        public void SetSpeedImmediate(float ms) { Speed = ms; }
        public void Refuel(float pct) { Fuel = Mathf.Min(100f, Fuel + pct); }
        public void AddNitro(float pct) { Nitro = Mathf.Min(Spec.nitroCap, Nitro + pct); }
        public void Slip(float seconds, float dir) { SlipTimer = seconds; SlipDir = dir; Shake = Mathf.Max(Shake, 0.6f); }
        public void Bump(float impulse) { Suspension += impulse; Shake = Mathf.Max(Shake, Mathf.Clamp01(impulse * 0.5f)); }

        public void Crash()
        {
            if (!alive) return; alive = false; tumbleT = 0; NitroActive = false; Shake = 1f;
            if (sparks) sparks.Play(); Crashed?.Invoke();
        }

        void FixedUpdate()
        {
            float dt = Mathf.Min(Time.fixedDeltaTime, 0.033f);
            var gm = GameManager.I;
            if (gm != null && gm.State != GameState.Playing && gm.State != GameState.Countdown && alive) return;
            if (!alive) { Tumble(dt); return; }

            bool counting = gm != null && gm.State == GameState.Countdown;
            float steerIn = counting ? 0f : RiderInput.Steer;
            bool wantBrake = !counting && RiderInput.Brake;
            bool wantGas = !counting && Fuel > 0f && RiderInput.Gas;
            bool wantNitro = !counting && RiderInput.Nitro && Nitro > 0.5f && Speed > 4f && Fuel > 0f;
            bool wantWheelie = !counting && RiderInput.Wheelie;
            float topMs = Spec.TopSpeedMs;

            // ----- engine & longitudinal -----
            if (wantNitro != NitroActive) { NitroActive = wantNitro; if (wantNitro) AudioManager.I?.Nitro(); }
            if (NitroActive) Nitro = Mathf.Max(0f, Nitro - 26f * (100f / Spec.nitroCap) * dt);
            float vmax = topMs * (NitroActive ? 1.28f : 1f) * (1f + 0.06f * Draft);
            float a;
            if (wantBrake)
            {
                // front-biased braking: loses bite while the front wheel is light
                a = -Spec.brake * Mathf.Lerp(1f, 0.35f, Mathf.Clamp01(WheelieAngle / 0.5f));
            }
            else if (wantGas)
            {
                float torque = TorqueCurve(Rpm01);
                a = Spec.accel * torque * (NitroActive ? 2.1f : 1f) * Mathf.Max(0.02f, 1f - Mathf.Pow(Speed / vmax, 2f));
                a += Spec.accel * 0.7f * Draft;
            }
            else a = -(0.5f + 0.0016f * Speed * Speed) - (Fuel <= 0f ? 1.8f : 0f);   // engine braking + drag + empty tank
            if (Speed > vmax * 1.001f && !wantBrake) a = Mathf.Min(a, -4f);
            Braking = wantBrake && Speed > 3f;
            Speed = Mathf.Max(0f, Speed + a * dt);

            // gears / rpm (simple ratio model; drives audio pitch + shift lights + shift kick)
            int gears = Spec.gears; float ratio = Mathf.Clamp01(Speed / (topMs * 1.02f)); float gf = ratio * gears; int g = Mathf.Min(gears - 1, Mathf.FloorToInt(gf));
            int newGear = g + 1;
            if (newGear != Gear) { bool up = newGear > Gear; Gear = newGear; Rpm01 *= 0.72f; if (up && Speed > 3f) { Suspension -= 0.5f; GearShifted?.Invoke(Gear); if (wantGas && UnityEngine.Random.value < 0.8f) Backfire(); } }
            float rpmTarget = Speed < 1.2f ? 0.1f + (wantGas ? 0.3f : 0f) : 0.28f + 0.72f * (gf - g) + (NitroActive ? 0.06f : 0f);
            Rpm01 += (Mathf.Clamp(rpmTarget, 0.08f, 1f) - Rpm01) * Mathf.Min(1f, dt * 9f);
            if (!wantGas && Rpm01 > 0.55f && Speed > 8f && UnityEngine.Random.value < dt * 2.2f) Backfire();   // overrun pops

            // fuel
            float burn = (0.17f + SpeedKmh * 0.0034f) * Spec.fuelEconomy * (NitroActive ? 2.3f : 1f) * (wantGas ? 1f : 0.45f) * (10f / Spec.tankLitres) * 1.15f;
            Fuel = Mathf.Max(0f, Fuel - burn * dt);

            // ----- lateral: exponential smoothing (instant taps, crisp centring) -----
            float speedFrac = Mathf.Min(Speed / topMs, 1f);
            float latMax = (6.8f - speedFrac * 2.4f) * Spec.handling;
            float slipF = SlipTimer > 0f ? 0.3f : 1f; SlipTimer = Mathf.Max(0f, SlipTimer - dt);
            float rate = (Mathf.Approximately(steerIn, 0f) ? 20f : 15f) * Mathf.Sqrt(Spec.handling) * slipF;
            LateralVel += (steerIn * latMax - LateralVel) * (1f - Mathf.Exp(-rate * dt));
            if (SlipTimer > 0f) LateralVel += SlipDir * 7f * dt;
            X += LateralVel * dt;
            if (Mathf.Abs(X) > clampX)
            {   // scraping the barrier
                if (Speed > 8f && sparks && !sparks.isPlaying) sparks.Play();
                Shake = Mathf.Max(Shake, 0.3f); X = Mathf.Clamp(X, -clampX, clampX); LateralVel *= 0.2f;
            }
            else if (sparks && sparks.isPlaying && alive) sparks.Stop();

            // lean from lateral acceleration (tan φ = ay/g) blended with a velocity term for readability
            float ay = (LateralVel - prevVx) / Mathf.Max(dt, 1e-4f); prevVx = LateralVel;
            float leanTarget = -Mathf.Atan(Mathf.Clamp(ay, -30f, 30f) / G) * 0.45f - Mathf.Clamp(LateralVel / 7f, -1f, 1f) * 0.5f;
            Lean = Mathf.Lerp(Lean, Mathf.Clamp(leanTarget, -0.62f, 0.62f), 1f - Mathf.Exp(-12f * dt));
            Yaw = -LateralVel * 0.018f;

            // ----- wheelie: pitch dynamics with COM shifting -----
            WheelieActive = WheelieAngle > 0.12f;
            float engineTorque = wantGas ? (a > 0 ? a : 0f) * Spec.wheelieTorque * 0.085f * (Speed < topMs * 0.65f ? 1f : 0.3f) : 0f;
            float pull = wantWheelie && Speed > 4f ? 3.2f * Spec.wheelieTorque : 0f;
            comShift = Mathf.MoveTowards(comShift, wantWheelie ? 1f : 0f, dt * 2.5f);              // rider leans back → COM moves rearward
            float lever = Spec.comHeight / Spec.wheelBase;                                          // tipping lever (height / wheelbase)
            float restore = (G / (Spec.wheelBase * 1.6f)) * Mathf.Sin(WheelieAngle) * (1.05f - 0.6f * comShift);
            float brakeDrop = wantBrake ? 9f : 0f;
            WheelieVel += (engineTorque * 10f * lever + pull - restore - brakeDrop * Mathf.Sign(WheelieAngle + 0.0001f) * Mathf.Min(WheelieAngle, 0.3f)) * dt;
            WheelieVel *= 1f - Mathf.Min(1f, 1.6f * dt);                                           // damping
            WheelieAngle = Mathf.Max(0f, WheelieAngle + WheelieVel * dt);
            if (WheelieAngle <= 0f && WheelieVel < 0f) WheelieVel = 0f;
            if (WheelieAngle > 0.2f) WheelieStyle?.Invoke(60f * Mathf.Min(WheelieAngle, 0.7f) * dt);     // GameManager converts to score × multiplier
            if (WheelieAngle > 1.0f) { Crash(); return; }                                              // looped out

            // ----- suspension spring-damper -----
            float susTarget = Mathf.Clamp(a * 0.0045f, -0.09f, 0.05f);
            SuspensionVel += (150f * (susTarget - Suspension) - 13f * SuspensionVel) * dt; Suspension += SuspensionVel * dt;

            Shake = Mathf.Max(0f, Shake - dt * 2.5f);
            if (NitroActive && nitroFlame && !nitroFlame.isPlaying) nitroFlame.Play(); else if (!NitroActive && nitroFlame && nitroFlame.isPlaying) nitroFlame.Stop();

            // ----- integrate -----
            transform.position = new Vector3(X, 0f, transform.position.z + Speed * dt);
            rb.MovePosition(transform.position);
            transform.rotation = Quaternion.Euler(0f, Yaw * Mathf.Rad2Deg, 0f);
            wheelSpin += Speed / wheelRadius * dt;
            Apply();
        }
        float SuspensionVel;

        void Apply()
        {
            if (leanPivot) leanPivot.localRotation = Quaternion.Euler(0, 0, Lean * Mathf.Rad2Deg);
            if (pitchPivot)
            {
                pitchPivot.localRotation = Quaternion.Euler(-(WheelieAngle + Suspension) * Mathf.Rad2Deg, 0, 0);
                pitchPivot.localPosition = new Vector3(0, Suspension * 0.25f, 0);
            }
            float deg = wheelSpin * Mathf.Rad2Deg;
            if (frontWheel) frontWheel.localRotation = Quaternion.Euler(deg, 0, 0);
            if (rearWheel) rearWheel.localRotation = Quaternion.Euler(deg, 0, 0);
            if (handlebars) handlebars.localRotation = Quaternion.Euler(0, (Yaw * 2.2f - LateralVel * 0.02f) * Mathf.Rad2Deg, 0);
        }

        void Tumble(float dt)
        {
            tumbleT += dt; Speed = Mathf.Max(0f, Speed - 14f * dt);
            transform.position += new Vector3(Mathf.Sign(LateralVel + 0.01f) * 2.5f * dt * Mathf.Exp(-tumbleT * 2f), 0, Speed * dt);
            if (leanPivot) leanPivot.localRotation = Quaternion.Euler(0, 0, Mathf.Min(tumbleT * 220f, 88f) * (LateralVel >= 0 ? -1 : 1));
        }

        void Backfire() { if (backfire) backfire.Emit(6); AudioManager.I?.Pop(); }

        /// <summary>Engine torque vs rpm: strong mid-range, tapering near the limiter.</summary>
        static float TorqueCurve(float rpm) => Mathf.Lerp(0.55f, 1f, Mathf.SmoothStep(0f, 0.45f, rpm)) * (1f - 0.35f * Mathf.SmoothStep(0.8f, 1f, rpm));
    }
}
