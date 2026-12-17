import { Route, Routes } from 'react-router-dom'

import { LaunchProvider } from './components/LaunchDrawer'
import { Layout } from './components/Layout'
import { Empty } from './components/ui'
import Agents from './pages/Agents'
import Analyses from './pages/Analyses'
import BeforeAfter from './pages/BeforeAfter'
import Compare from './pages/Compare'
import RunDetail from './pages/RunDetail'
import Runs from './pages/Runs'
import Schedules from './pages/Schedules'
import Settings from './pages/Settings'
import SiteDetail from './pages/SiteDetail'
import Sites from './pages/Sites'
import TaskEditor from './pages/TaskEditor'
import Today from './pages/Today'

export default function App() {
  return (
    <LaunchProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<Today />} />
          <Route path="/sites" element={<Sites />} />
          <Route path="/sites/:id" element={<SiteDetail />} />
          <Route path="/taches/nouvelle" element={<TaskEditor />} />
          <Route path="/taches/:id" element={<TaskEditor />} />
          <Route path="/essais" element={<Runs />} />
          <Route path="/essais/:id" element={<RunDetail />} />
          <Route path="/analyses" element={<Analyses />} />
          <Route path="/analyses/:tab" element={<Analyses />} />
          <Route path="/comparer" element={<Compare />} />
          <Route path="/avant-apres" element={<BeforeAfter />} />
          <Route path="/planifications" element={<Schedules />} />
          <Route path="/agents" element={<Agents />} />
          <Route path="/reglages" element={<Settings />} />
          <Route path="*" element={<Empty title="Page introuvable">Cette adresse ne correspond à aucune page du portail.</Empty>} />
        </Routes>
      </Layout>
    </LaunchProvider>
  )
}
