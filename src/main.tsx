import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Tell the inline boot watchdog in index.html that the bundle executed;
// React replaces the static splash with the branded loading state.
document.documentElement.dataset.metjarBooted = 'true';
createRoot(document.getElementById('root')!).render(<App />);
