import { createRoot } from 'react-dom/client';
import Root from './Root';
import './styles.css';

const el = document.getElementById('root');
if (el) createRoot(el).render(<Root />);
