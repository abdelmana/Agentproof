import { useQuery } from '@tanstack/react-query'

import { get, qs } from './client'
import type {
  Agent, BreakdownRow, Catalog, Costs, IssueStats, Launch, Matrix, Overview, QueueState, RunDetail,
  ProviderInfo, ProviderModel, RunSummary, Schedule, Series, SettingsInfo, Site, SiteScore, Task,
} from './types'

export interface StatFilters { days: number; site_id?: number; agent_id?: number; task_id?: number; exclude_demo?: boolean }

export const useCatalog = () => useQuery({ queryKey: ['catalog'], queryFn: () => get<Catalog>('/catalog'), staleTime: Infinity })
export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: () => get<SettingsInfo>('/settings') })

export const useQueue = () =>
  useQuery({
    queryKey: ['queue'],
    queryFn: () => get<QueueState>('/queue'),
    refetchInterval: (q) => (q.state.data && (q.state.data.running.length || q.state.data.queued_total) ? 1500 : 5000),
  })

export const useSites = () => useQuery({ queryKey: ['sites'], queryFn: () => get<Site[]>('/sites') })
export const useSite = (id: number) =>
  useQuery({ queryKey: ['site', id], queryFn: () => get<Site & { tasks: Task[]; score: SiteScore | null }>(`/sites/${id}`), enabled: id > 0 })
export const useTasks = (siteId?: number) =>
  useQuery({ queryKey: ['tasks', siteId ?? 'all'], queryFn: () => get<Task[]>(`/tasks${qs({ site_id: siteId })}`) })
export const useTask = (id: number | null) =>
  useQuery({ queryKey: ['task', id], queryFn: () => get<Task>(`/tasks/${id}`), enabled: id !== null })
export const useAgents = (days = 90) => useQuery({ queryKey: ['agents', days], queryFn: () => get<Agent[]>(`/agents?days=${days}`) })
export const useProviders = () => useQuery({ queryKey: ['providers'], queryFn: () => get<ProviderInfo[]>('/providers') })
export const useProviderModels = (providerId: string) =>
  useQuery({ queryKey: ['provider-models', providerId], queryFn: () => get<ProviderModel[]>(`/providers/${providerId}/models`),
    enabled: !!providerId, staleTime: 3_600_000, retry: 0 })
export const useSchedules = () => useQuery({ queryKey: ['schedules'], queryFn: () => get<Schedule[]>('/schedules') })
export const useLaunches = () => useQuery({ queryKey: ['launches'], queryFn: () => get<Launch[]>('/launches?limit=30') })

export interface RunFilters { site_id?: number; task_id?: number; agent_id?: number; verdict?: string; status?: string; q?: string; page?: number; size?: number }
export const useRuns = (f: RunFilters, live = false) =>
  useQuery({
    queryKey: ['runs', f],
    queryFn: () => get<{ total: number; page: number; size: number; items: RunSummary[] }>(`/runs${qs({ ...f })}`),
    refetchInterval: live ? 3000 : false,
  })

export const useRun = (id: number) =>
  useQuery({
    queryKey: ['run', id],
    queryFn: () => get<RunDetail>(`/runs/${id}`),
    enabled: id > 0,
    refetchInterval: (q) => (q.state.data && ['queued', 'running'].includes(q.state.data.status) ? 1500 : false),
  })

const statQuery = <T,>(name: string, path: string, f: StatFilters, extra: Record<string, string | number | undefined> = {}) =>
  ({ queryKey: ['stats', name, f, extra], queryFn: () => get<T>(`/stats/${path}${qs({ ...f, ...extra })}`) })

export const useOverview = (f: StatFilters) => useQuery(statQuery<Overview>('overview', 'overview', f))
export const useBreakdown = (dimension: string, f: StatFilters) =>
  useQuery(statQuery<BreakdownRow[]>('breakdown', 'breakdown', f, { dimension }))
export const useTimeseries = (f: StatFilters, group_by?: string, bucket = 'day') =>
  useQuery(statQuery<Series[]>('timeseries', 'timeseries', f, { group_by, bucket }))
export const useMatrix = (f: StatFilters, rows = 'task', cols = 'agent') =>
  useQuery(statQuery<Matrix>('matrix', 'matrix', f, { rows, cols }))
export const useIssueStats = (f: StatFilters) => useQuery(statQuery<IssueStats>('issues', 'issues', f))
export const useScores = (f: StatFilters) => useQuery(statQuery<SiteScore[]>('scores', 'scores', f))
export const useCosts = (f: StatFilters) => useQuery(statQuery<Costs>('costs', 'costs', f))
