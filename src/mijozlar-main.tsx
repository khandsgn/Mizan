import React from 'react';
import ReactDOM from 'react-dom/client';
import { SegmentaApp } from './apps/SegmentaApp';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <SegmentaApp />
  </React.StrictMode>
);
