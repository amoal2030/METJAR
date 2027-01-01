import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {checkForNewerBuild} from './services/buildVersion.ts';
import {recordLocalError} from './services/growthFeatures.ts';

// Local error monitoring (no paid service): last errors stay on
// this device and show in the org growth section for support.
window.addEventListener('error', (e) => recordLocalError(e.message || 'window error'));
window.addEventListener('unhandledrejection', (e) =>
  recordLocalError(e.reason instanceof Error ? e.reason.message : String(e.reason)));

// Tell the inline boot watchdog in index.html that the bundle executed;
// React replaces the static splash with the branded loading state.
document.documentElement.dataset.metjarBooted = 'true';
createRoot(document.getElementById('root')!).render(<App />);

void checkForNewerBuild();
