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
          <Route path="/tasks/new" element={<TaskEditor />} />
          <Route path="/tasks/:id" element={<TaskEditor />} />
          <Route path="/runs" element={<Runs />} />
          <Route path="/runs/:id" element={<RunDetail />} />
          <Route path="/analytics" element={<Analyses />} />
          <Route path="/analytics/:tab" element={<Analyses />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/before-after" element={<BeforeAfter />} />
          <Route path="/schedules" element={<Schedules />} />
          <Route path="/agents" element={<Agents />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Empty title="Page not found">This address does not match any page in the portal.</Empty>} />
        </Routes>
      </Layout>
    </LaunchProvider>
  )
}
