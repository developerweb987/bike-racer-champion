using UnityEngine;

namespace BikeRacerChampion
{
    /// <summary>
    /// Sits on each bike visual prefab (CD70 / CG125 / GS150) and hands its pivots to the controller at spawn.
    /// Prefab hierarchy:  BikeRoot ▸ Lean ▸ Pitch ▸ { Body (paint renderers), FrontFork ▸ Handlebars ▸ FrontWheel, RearWheel, Rider (Animator + RiderAnimator), anchors… }
    /// The 150cc prefab shows the front disc brake; the CG125 has the boxy chrome-fendered tank and an AudioReverb-friendly loud exhaust.
    /// </summary>
    public class BikeRig : MonoBehaviour
    {
        public Transform lean, pitch, handlebars, frontWheel, rearWheel, exhaust;
        public Renderer[] paintRenderers; public ParticleSystem sparks, backfire, nitroFlame, dust;
        public Renderer brakeLight; public Light headLamp;
        public RiderAnimator rider; public Transform handlebarCamAnchor;
        public float wheelRadius = 0.32f;

        public void Bind(MotorcycleController c, int colorIndex)
        {
            c.leanPivot = lean; c.pitchPivot = pitch; c.handlebars = handlebars; c.frontWheel = frontWheel; c.rearWheel = rearWheel;
            c.exhaustFlashPoint = exhaust; c.sparks = sparks; c.backfire = backfire; c.nitroFlame = nitroFlame; c.dust = dust; c.wheelRadius = wheelRadius;
            if (rider) rider.bike = c;
            var cam = FindObjectOfType<CameraRig>(); if (cam && handlebarCamAnchor) cam.handlebarAnchor = handlebarCamAnchor;
            SetColor(colorIndex);
            if (headLamp) headLamp.enabled = GameManager.I != null && GameManager.I.tracks != null;
        }

        public void SetColor(int idx)
        {
            var col = BikeCatalog.Colors[Mathf.Clamp(idx, 0, BikeCatalog.Colors.Length - 1)]; var mpb = new MaterialPropertyBlock();
            foreach (var r in paintRenderers) { if (!r) continue; r.GetPropertyBlock(mpb); mpb.SetColor("_BaseColor", col); r.SetPropertyBlock(mpb); }   // URP/Lit
        }
    }
}
