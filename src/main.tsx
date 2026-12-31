import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { preloadAssets } from './game/assets';

// Note: no <StrictMode> — the WebGL game owns a long-lived renderer that must not be created twice in dev.
// Optional CC0 textures are preloaded first (6 s cap); each has a procedural fallback, so this can never block the game.
void preloadAssets().finally(() => createRoot(document.getElementById('root')!).render(<App />));
