// 関門 G1 の確認用ページ（apps/web/gate.html）。npm run build:gate で 1 つの静的なページになる。
// 見比べる面（Compare）と触る面（Touch）。どちらが開いているかは location.hash（route.ts）。

import '@fontsource/zen-maru-gothic/500.css';
import './gate.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Gate } from './Gate.tsx';

const root = document.getElementById('root');
if (!root) throw new Error('#root がない');

createRoot(root).render(
  <StrictMode>
    <Gate />
  </StrictMode>,
);
