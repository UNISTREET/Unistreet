import { Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/Layout'
import Discover from './pages/Discover'
import Trade from './pages/Trade'
import Portfolio from './pages/Portfolio'
import Token from './pages/Token'
import Launch from './pages/Launch'
import About from './pages/About'
import Admin from './pages/Admin'
import { ADMIN_PATH } from './config/admin'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Navigate to="/home" replace />} />
        <Route path="/home" element={<Discover />} />
        <Route path="/trade" element={<Trade />} />
        <Route path="/trade/:symbol" element={<Trade />} />
        <Route path="/portfolio" element={<Portfolio />} />
        <Route path="/token/:address" element={<Token />} />
        <Route path="/launch" element={<Launch />} />
        <Route path="/about" element={<About />} />
        <Route path={ADMIN_PATH} element={<Admin />} />
        <Route path="*" element={<Navigate to="/home" replace />} />
      </Route>
    </Routes>
  )
}
