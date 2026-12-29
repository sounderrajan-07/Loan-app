import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/fonts.css';
import { preloadAppFonts } from './lib/fontPreload';
import './styles/tailwind.css';
import './styles/designSystem.css';
import './styles/ai-theme.css';
import './styles/landing.css';
import App from './App';
import { SplashScreen } from './components/ui/SplashScreen';
import { ThemeProvider } from './context/ThemeContext';
import { WorkspaceProvider } from './context/WorkspaceContext';

preloadAppFonts();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
      <WorkspaceProvider>
        <SplashScreen />
        <App />
      </WorkspaceProvider>
    </ThemeProvider>
  </React.StrictMode>
);
