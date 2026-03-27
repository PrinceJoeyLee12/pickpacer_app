import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
// Amplify.configure will be added after amplify_outputs.json is generated in Task 2

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
