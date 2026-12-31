#if UNITY_EDITOR
using System.IO;
using UnityEditor;
using UnityEngine;

namespace BikeRacerChampion.EditorTools
{
    /// <summary>Menu ▸ BikeRacer ▸ Build WebGL (Vercel). Applies size/perf-friendly settings and writes to /Build/WebGL (what vercel.json serves).</summary>
    public static class WebGLBuild
    {
        [MenuItem("BikeRacer/Apply WebGL Settings")]
        public static void ApplySettings()
        {
            PlayerSettings.companyName = "HA Khan"; PlayerSettings.productName = "Bike Racer Champion";
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Brotli;          // vercel.json adds the matching Content-Encoding headers
            PlayerSettings.WebGL.decompressionFallback = false;                               // we serve proper headers, so no JS decompressor needed
            PlayerSettings.WebGL.dataCaching = true;
            PlayerSettings.WebGL.exceptionSupport = WebGLExceptionSupport.None;               // smaller + faster; use ExplicitlyThrownExceptionsOnly while debugging
            PlayerSettings.WebGL.linkerTarget = WebGLLinkerTarget.Wasm;
            PlayerSettings.WebGL.memorySize = 512;                                            // MB initial heap; increase if you add big audio/textures
            PlayerSettings.SetManagedStrippingLevel(BuildTargetGroup.WebGL, ManagedStrippingLevel.Medium);
            PlayerSettings.SetScriptingBackend(BuildTargetGroup.WebGL, ScriptingImplementation.IL2CPP);
            PlayerSettings.colorSpace = ColorSpace.Linear;
            PlayerSettings.defaultWebScreenWidth = 1280; PlayerSettings.defaultWebScreenHeight = 720;
            PlayerSettings.runInBackground = false;
            Debug.Log("BikeRacer: WebGL settings applied.");
        }

        [MenuItem("BikeRacer/Build WebGL (Vercel)")]
        public static void Build()
        {
            ApplySettings();
            string[] scenes = { "Assets/Scenes/Game.unity" };
            string outDir = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "Build", "WebGL");
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions { scenes = scenes, locationPathName = outDir, target = BuildTarget.WebGL, options = BuildOptions.None });
            var vj = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "vercel.json");
            if (File.Exists(vj) && Directory.Exists(outDir)) File.Copy(vj, Path.Combine(outDir, "vercel.json"), true);   // so `vercel --prod` inside Build/WebGL just works
            Debug.Log("BikeRacer WebGL build: " + report.summary.result + "  →  " + outDir);
        }
    }
}
#endif
