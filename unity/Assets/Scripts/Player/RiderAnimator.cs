using UnityEngine;

namespace BikeRacerChampion
{
    /// <summary>
    /// Procedural "Banda" posture on a Humanoid rig — no frog stance:
    ///   hands → handlebar grips, feet → pegs, knees pinned inward against the tank (IK hints),
    ///   torso/head lean with the bike into corners, tuck forward at speed / nitro, shoulders drop, head looks into the turn.
    /// Setup: rider prefab with Animator (Avatar = Humanoid, any controller with an idle pose), parented under the bike's leanPivot.
    /// Create empty child transforms on the bike: gripL/gripR (on the handlebar ends), pegL/pegR, kneeHintL/kneeHintR (just beside the tank, slightly forward).
    /// Animator layer must have "IK Pass" enabled.
    /// </summary>
    [RequireComponent(typeof(Animator))]
    public class RiderAnimator : MonoBehaviour
    {
        public MotorcycleController bike;
        public Transform gripL, gripR, pegL, pegR, kneeHintL, kneeHintR;
        [Header("Posture")]
        [Range(0, 40)] public float baseForwardLeanDeg = 22f;
        [Range(0, 50)] public float tuckLeanDeg = 38f;
        [Range(0, 1)] public float cornerBodyFollow = 0.45f;   // fraction of bike lean the torso copies
        [Range(0, 1)] public float headLookFactor = 0.5f;
        public float smooth = 12f;

        Animator anim; Transform spine, chest, head;
        float tuck, lean, lookYaw;

        void Awake()
        {
            anim = GetComponent<Animator>();
            spine = anim.GetBoneTransform(HumanBodyBones.Spine);
            chest = anim.GetBoneTransform(HumanBodyBones.Chest);
            head = anim.GetBoneTransform(HumanBodyBones.Head);
        }

        void OnAnimatorIK(int layer)
        {
            if (!bike) return;
            float w = 1f;
            SetHand(AvatarIKGoal.LeftHand, gripL, w); SetHand(AvatarIKGoal.RightHand, gripR, w);
            SetHand(AvatarIKGoal.LeftFoot, pegL, w);  SetHand(AvatarIKGoal.RightFoot, pegR, w);
            // knees snug against the tank
            SetHint(AvatarIKHint.LeftKnee, kneeHintL, 1f); SetHint(AvatarIKHint.RightKnee, kneeHintR, 1f);
            // elbows tucked slightly in/down
            anim.SetIKHintPositionWeight(AvatarIKHint.LeftElbow, 0.6f); anim.SetIKHintPositionWeight(AvatarIKHint.RightElbow, 0.6f);
            anim.SetIKHintPosition(AvatarIKHint.LeftElbow, gripL.position + (-bike.transform.right * 0.12f) + Vector3.down * 0.25f);
            anim.SetIKHintPosition(AvatarIKHint.RightElbow, gripR.position + (bike.transform.right * 0.12f) + Vector3.down * 0.25f);
        }

        void SetHand(AvatarIKGoal g, Transform t, float w)
        {
            if (!t) return;
            anim.SetIKPositionWeight(g, w); anim.SetIKRotationWeight(g, w * 0.8f);
            anim.SetIKPosition(g, t.position); anim.SetIKRotation(g, t.rotation);
        }
        void SetHint(AvatarIKHint h, Transform t, float w) { if (!t) return; anim.SetIKHintPositionWeight(h, w); anim.SetIKHintPosition(h, t.position); }

        void LateUpdate()
        {
            if (!bike || spine == null) return;
            float dt = Time.deltaTime;
            float speedFrac = Mathf.Clamp01(bike.Speed / Mathf.Max(1f, bike.Spec.TopSpeedMs));
            float wantTuck = Mathf.Clamp01(speedFrac * 0.85f + (bike.NitroActive ? 0.5f : 0f) - (bike.Braking ? 0.35f : 0f) - (bike.WheelieAngle > 0.2f ? 0.5f : 0f));
            tuck = Mathf.Lerp(tuck, wantTuck, 1f - Mathf.Exp(-smooth * dt));
            lean = Mathf.Lerp(lean, bike.Lean, 1f - Mathf.Exp(-smooth * dt));
            lookYaw = Mathf.Lerp(lookYaw, -bike.LateralVel * 3.5f, 1f - Mathf.Exp(-6f * dt));

            float fwd = Mathf.Lerp(baseForwardLeanDeg, tuckLeanDeg, tuck);
            // lower spine pitches forward, chest follows; lean copies a fraction of the bike's roll (rider "hangs off" slightly)
            spine.localRotation *= Quaternion.Euler(fwd * 0.55f, 0, -lean * Mathf.Rad2Deg * cornerBodyFollow);
            if (chest) chest.localRotation *= Quaternion.Euler(fwd * 0.45f, 0, -lean * Mathf.Rad2Deg * cornerBodyFollow * 0.6f);
            // keep the head level-ish and looking down the road / into the turn
            if (head) head.localRotation *= Quaternion.Euler(-fwd * 0.75f, lookYaw * headLookFactor, lean * Mathf.Rad2Deg * 0.35f);
        }
    }
}
