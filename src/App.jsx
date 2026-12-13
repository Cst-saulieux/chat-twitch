import { BrowserRouter, Routes, Route } from 'react-router-dom'
import Home from './pages/Home.jsx'
import Admin from './pages/Admin.jsx'
import Customizer from './pages/Customizer.jsx'
import Overlay from './pages/Overlay.jsx'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/customizer" element={<Customizer />} />
        <Route path="/overlay" element={<Overlay />} />
        <Route path="/overlay/:token" element={<Overlay />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </BrowserRouter>
  )
}