import React from 'react';import{createRoot}from'react-dom/client';import Shop from './Shop';import'./style.css';createRoot(document.getElementById('root')!).render(<React.StrictMode><Shop/></React.StrictMode>);
if('serviceWorker' in navigator)window.addEventListener('load',()=>void navigator.serviceWorker.register('/sw.js'));
