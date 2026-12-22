import React from 'react';
import { createRoot } from 'react-dom/client';
// Fontes (offline, empacotadas no app)
import '@fontsource/orbitron/600.css';
import '@fontsource/orbitron/800.css';
import '@fontsource/oswald/500.css';
import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '@fontsource/chakra-petch/400.css';
import '@fontsource/chakra-petch/600.css';
import '@fontsource/chakra-petch/700.css';
import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/700.css';
import '@fontsource/oxanium/400.css';
import '@fontsource/oxanium/600.css';
import '@fontsource/oxanium/700.css';
import './styles.css';
import { applyAppearance } from './themes.js';
import App from './App.jsx';

applyAppearance({ theme: 'padrao' });
createRoot(document.getElementById('root')).render(<App />);
