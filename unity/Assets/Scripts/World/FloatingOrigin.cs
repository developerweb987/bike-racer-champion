using UnityEngine;
using UnityEngine.SceneManagement;

namespace BikeRacerChampion
{
    /// <summary>
    /// Keeps coordinates small (float precision) on long runs: when the bike passes <see cref="threshold"/> metres the whole scene
    /// is shifted back by that amount. Add ONCE to the GameManager object. Particle systems should use Local simulation space
    /// (or call ParticleSystem.Clear) to avoid visible hops.
    /// </summary>
    public class FloatingOrigin : MonoBehaviour
    {
        public Transform target; public float threshold = 1500f;
        public static event System.Action<float> Shifted;
        static readonly System.Collections.Generic.List<GameObject> roots = new System.Collections.Generic.List<GameObject>(64);

        void LateUpdate()
        {
            if (!target || target.position.z < threshold) return;
            float s = Mathf.Floor(target.position.z / 400f) * 400f;   // multiple of the 40 m road segment so streaming stays aligned
            roots.Clear(); SceneManager.GetActiveScene().GetRootGameObjects(roots);
            foreach (var r in roots) r.transform.position += new Vector3(0, 0, -s);
            Shifted?.Invoke(s);
        }
    }
}
