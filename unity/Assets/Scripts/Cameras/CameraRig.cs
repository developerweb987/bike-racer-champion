using UnityEngine;

namespace BikeRacerChampion
{
    /// <summary>
    /// Three cameras blended by a smooth transition: low Chase (default), first-person Handlebar (head-bob, mirrors/dial live on the bike prefab) and Action cam.
    /// FOV widens with speed (ease-in) and with Nitro; shake only on boost / potholes / near-misses / barrier scrape.
    /// </summary>
    public class CameraRig : MonoBehaviour
    {
        public MotorcycleController bike; public Camera cam;
        public Transform handlebarAnchor;           // child of the bike, at rider eye height
        public CamMode mode = CamMode.Chase;
        public float baseFov = 62f, maxFovGain = 17f, nitroFov = 9f;
        public Vector3 chaseOffset = new Vector3(0f, 1.5f, -3.6f), actionOffset = new Vector3(2.2f, 0.7f, -3.2f);
        public float followSmooth = 7f, switchSmooth = 3f;

        float fov, switchT; Vector3 pos; Quaternion rot;
        public System.Action<CamMode> ModeChanged;

        public void Cycle() { mode = (CamMode)(((int)mode + 1) % 3); switchT = 0.7f; ModeChanged?.Invoke(mode); }
        public void Snap() { fov = baseFov; LateUpdate(); pos = cam.transform.position; rot = cam.transform.rotation; }

        void LateUpdate()
        {
            if (!bike || !cam) return;
            float dt = Time.unscaledDeltaTime; var b = bike.transform.position;
            float sp = Mathf.Clamp01(bike.Speed / Mathf.Max(1f, bike.Spec.TopSpeedMs));
            float tFov = baseFov + maxFovGain * sp * sp * (3f - 2f * sp) + (bike.NitroActive ? nitroFov : 0f) + (mode == CamMode.Handlebar ? 12f : 0f);
            fov = Mathf.Lerp(fov <= 0 ? tFov : fov, tFov, 1f - Mathf.Exp(-4f * dt)); cam.fieldOfView = fov;

            Vector3 tp; Quaternion tr; float follow = switchT > 0f ? switchSmooth : followSmooth; switchT = Mathf.Max(0f, switchT - dt);
            switch (mode)
            {
                case CamMode.Handlebar:
                    {
                        float f = 6f + sp * 12f, amp = 0.006f + sp * 0.012f;                         // subtle head-bob
                        var bob = new Vector3(Mathf.Cos(Time.time * f * 0.5f) * amp * 0.5f, Mathf.Sin(Time.time * f) * amp, 0f);
                        tp = (handlebarAnchor ? handlebarAnchor.position : b + new Vector3(0, 1.3f, 0.1f)) + bob;
                        tr = Quaternion.LookRotation(new Vector3(bike.LateralVel * 0.15f, -0.02f, 22f)) * Quaternion.Euler(0, 0, -bike.Lean * Mathf.Rad2Deg * 0.55f);
                        follow = switchT > 0f ? 3.5f : 14f; break;
                    }
                case CamMode.Action:
                    tp = b + actionOffset + new Vector3(bike.X * 0.1f, bike.WheelieAngle * 0.5f, 0);
                    tr = Quaternion.LookRotation(b + new Vector3(0, 0.9f, 4f) - tp) * Quaternion.Euler(0, 0, -bike.Lean * Mathf.Rad2Deg * 0.25f); break;
                default:
                    tp = b + new Vector3(chaseOffset.x + bike.X * -0.14f, chaseOffset.y + bike.WheelieAngle * 0.6f, chaseOffset.z - bike.WheelieAngle * 0.9f);   // slight lateral lag
                    tr = Quaternion.LookRotation(new Vector3(b.x * 0.93f, 0.92f, b.z + 7f) - tp) * Quaternion.Euler(0, 0, -bike.Lean * Mathf.Rad2Deg * 0.22f); break;
            }
            if (pos == Vector3.zero) { pos = tp; rot = tr; }
            float k = 1f - Mathf.Exp(-follow * dt); pos = Vector3.Lerp(pos, tp, k); rot = Quaternion.Slerp(rot, tr, 1f - Mathf.Exp(-(follow + 3f) * dt));

            float sh = bike.Shake * 0.12f; Vector3 jitter = sh > 0.001f ? new Vector3(Random.value - 0.5f, Random.value - 0.5f, 0f) * sh : Vector3.zero;
            cam.transform.SetPositionAndRotation(pos + jitter, rot);
        }
    }
}
