import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import { Home } from './Home';
import { Workspace } from './Workspace';
import './index.css';

function App() {
  const [id, setId] = useState(location.hash.slice(2));
  useEffect(() => { const f = () => setId(location.hash.slice(2)); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return id ? <Workspace key={id} id={id} /> : <Home />;
}
createRoot(document.getElementById('root')!).render(<App />);
