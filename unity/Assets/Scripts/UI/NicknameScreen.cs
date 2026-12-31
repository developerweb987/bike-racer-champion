using UnityEngine;
using UnityEngine.UI;

namespace BikeRacerChampion
{
    /// <summary>"Enter Your Rider Name" modal shown on first launch (after the splash) and from the menu's Switch Rider button.</summary>
    public class NicknameScreen : MonoBehaviour
    {
        public InputField input; public Text errorText, counterText, creditText; public Button confirm, cancel; public Transform riderList; public Button riderButtonPrefab;
        public bool firstRun;

        void OnEnable()
        {
            input.characterLimit = PlayerStore.NameMax; input.text = ""; errorText.text = "";
            cancel.gameObject.SetActive(!firstRun && PlayerStore.HasProfile);
            if (creditText) creditText.text = Brand.Credit;
            input.onValueChanged.AddListener(OnChanged); confirm.onClick.AddListener(Submit); cancel.onClick.AddListener(() => gameObject.SetActive(false));
            RebuildRiders(); OnChanged("");
            input.ActivateInputField();
        }
        void OnDisable() { input.onValueChanged.RemoveListener(OnChanged); confirm.onClick.RemoveListener(Submit); cancel.onClick.RemoveAllListeners(); }

        void OnChanged(string s)
        {
            var err = string.IsNullOrWhiteSpace(s) ? null : PlayerStore.Validate(s);
            errorText.text = err ?? ""; counterText.text = $"{PlayerStore.Normalize(s).Length}/{PlayerStore.NameMax}";
            confirm.interactable = !string.IsNullOrWhiteSpace(s) && err == null;      // empty names can never be submitted
        }

        void Submit()
        {
            var err = PlayerStore.SignIn(input.text); if (err != null) { errorText.text = err; return; }
            gameObject.SetActive(false); GameManager.I.SignedIn();
        }

        void RebuildRiders()
        {
            if (!riderList || !riderButtonPrefab) return;
            foreach (Transform c in riderList) Destroy(c.gameObject);
            foreach (var r in PlayerStore.Riders)
            {
                var name = r; var b = Instantiate(riderButtonPrefab, riderList); b.GetComponentInChildren<Text>().text = name;
                b.onClick.AddListener(() => { PlayerStore.SignIn(name); gameObject.SetActive(false); GameManager.I.SignedIn(); });
            }
        }
    }
}
