using UnityEngine;
using UnityEngine.EventSystems;

namespace BikeRacerChampion
{
    /// <summary>
    /// One place that merges keyboard (A/D, arrows), touch buttons, steering wheel UI and device tilt.
    /// Uses the legacy Input Manager (Project Settings > Player > Active Input Handling = Both or Old).
    /// Steering is returned RAW (no smoothing) — MotorcycleController applies exponential smoothing so lane changes are instant.
    /// </summary>
    public static class RiderInput
    {
        // set by UI (TouchButton / SteeringWheelUI / TiltToggle)
        public static float TouchSteer;               // -1..1
        public static bool TouchLeft, TouchRight, TouchGas, TouchBrake, TouchNitro, TouchWheelie;
        public static bool TiltEnabled; public static float TiltZero;
        public static bool AutoThrottle;              // default true on touch devices

        public static float Steer
        {
            get
            {
                float k = (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow) ? 1f : 0f) - (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow) ? 1f : 0f);
                float t = (TouchRight ? 1f : 0f) - (TouchLeft ? 1f : 0f) + TouchSteer;
                float tilt = TiltEnabled ? Mathf.Clamp((Input.acceleration.x - TiltZero) * 2.4f, -1f, 1f) : 0f;
                return Mathf.Clamp(k + t + tilt, -1f, 1f);
            }
        }
        public static bool Brake  => Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow) || TouchBrake;
        public static bool Gas    => Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow) || TouchGas || (AutoThrottle && !Brake);
        public static bool Nitro  => Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.RightShift) || TouchNitro;
        public static bool Wheelie => Input.GetKey(KeyCode.Space) || TouchWheelie;
        public static bool HornDown => Input.GetKeyDown(KeyCode.H);
        public static bool FlashDown => Input.GetKeyDown(KeyCode.F);
        public static bool ToolDown => Input.GetKeyDown(KeyCode.E);
        public static bool CameraDown => Input.GetKeyDown(KeyCode.C);
        public static bool RadioDown => Input.GetKeyDown(KeyCode.R);
        public static bool PauseDown => Input.GetKeyDown(KeyCode.Escape);
    }

    public enum TouchAction { Left, Right, Gas, Brake, Nitro, Wheelie }

    /// <summary>Put on any UI Image/Button: holds the matching RiderInput flag while pressed.</summary>
    public class TouchButton : MonoBehaviour, IPointerDownHandler, IPointerUpHandler, IPointerExitHandler
    {
        public TouchAction action;
        public void OnPointerDown(PointerEventData e) => Set(true);
        public void OnPointerUp(PointerEventData e) => Set(false);
        public void OnPointerExit(PointerEventData e) => Set(false);
        void OnDisable() => Set(false);
        void Set(bool v)
        {
            switch (action)
            {
                case TouchAction.Left: RiderInput.TouchLeft = v; break;
                case TouchAction.Right: RiderInput.TouchRight = v; break;
                case TouchAction.Gas: RiderInput.TouchGas = v; break;
                case TouchAction.Brake: RiderInput.TouchBrake = v; break;
                case TouchAction.Nitro: RiderInput.TouchNitro = v; break;
                case TouchAction.Wheelie: RiderInput.TouchWheelie = v; break;
            }
        }
    }

    /// <summary>On-screen steering wheel: drag horizontally / rotate; releases to centre instantly.</summary>
    public class SteeringWheelUI : MonoBehaviour, IDragHandler, IPointerDownHandler, IPointerUpHandler
    {
        public RectTransform wheel; public float maxPixels = 110f;
        Vector2 start;
        public void OnPointerDown(PointerEventData e) { start = e.position; }
        public void OnDrag(PointerEventData e) { RiderInput.TouchSteer = Mathf.Clamp((e.position.x - start.x) / maxPixels, -1f, 1f); if (wheel) wheel.localEulerAngles = new Vector3(0, 0, -RiderInput.TouchSteer * 80f); }
        public void OnPointerUp(PointerEventData e) { RiderInput.TouchSteer = 0; if (wheel) wheel.localEulerAngles = Vector3.zero; }
    }
}
