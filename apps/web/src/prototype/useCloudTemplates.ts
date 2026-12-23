import { useCallback, useEffect, useState } from 'react'
import { cloudUi } from '../copy'
import {
  CLOUD_SEASON,
  cloudAutoEnabled,
  fetchActiveTemplates,
  type CloudTemplateBundle,
  type CloudTemplateItem,
} from '../services/cloudApi'

export type TemplateSyncStatus = 'idle' | 'loading' | 'ready' | 'stale' | 'error'

export interface CloudTemplatesInfo {
  status: TemplateSyncStatus
  seasonId: string
  version: number | null
  templateCount: number
  counts: { project: number; event: number; resume: number; other: number }
  updatedAt: string | null
  etag: string | null
  fromCache: boolean
  error: string | null
  templates: CloudTemplateItem[]
}

interface CachedTemplates {
  bundle: CloudTemplateBundle
  etag: string
}

const cacheKey = `apc.cloud.templates.${CLOUD_SEASON}`

function readCache(): CachedTemplates | null {
  try {
    const raw = typeof window === 'undefined' ? null : window.localStorage.getItem(cacheKey)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<CachedTemplates>
    const bundle = parsed.bundle
    if (!bundle || typeof bundle !== 'object' || typeof bundle.seasonId !== 'string'
      || !Number.isSafeInteger(bundle.version) || !Array.isArray(bundle.templates)) return null
    return { bundle, etag: typeof parsed.etag === 'string' ? parsed.etag : bundle.etag ?? '' }
  } catch {
    return null
  }
}

function writeCache(value: CachedTemplates): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(cacheKey, JSON.stringify(value))
  } catch {
    /* 存储满或被禁用时仍可继续使用内存中的模板包。 */
  }
}

function countsOf(templates: CloudTemplateItem[]): CloudTemplatesInfo['counts'] {
  const counts = { project: 0, event: 0, resume: 0, other: 0 }
  for (const template of templates) {
    if (template.type === 'project') counts.project += 1
    else if (template.type === 'event') counts.event += 1
    else if (template.type === 'resume') counts.resume += 1
    else counts.other += 1
  }
  return counts
}

function fromBundle(bundle: CloudTemplateBundle, fromCache: boolean, status: TemplateSyncStatus, etag: string): CloudTemplatesInfo {
  const templates = Array.isArray(bundle.templates) ? bundle.templates : []
  return {
    status,
    seasonId: bundle.seasonId,
    version: bundle.version,
    templateCount: typeof bundle.templateCount === 'number' ? bundle.templateCount : templates.length,
    counts: countsOf(templates),
    updatedAt: bundle.updatedAt ?? null,
    etag,
    fromCache,
    error: null,
    templates,
  }
}

const emptyInfo: CloudTemplatesInfo = {
  status: 'idle', seasonId: CLOUD_SEASON, version: null, templateCount: 0,
  counts: { project: 0, event: 0, resume: 0, other: 0 },
  updatedAt: null, etag: null, fromCache: false, error: null, templates: [],
}

function initialState(): CloudTemplatesInfo {
  const cached = readCache()
  return cached ? fromBundle(cached.bundle, true, 'stale', cached.etag) : emptyInfo
}

export function useCloudTemplates() {
  const [info, setInfo] = useState<CloudTemplatesInfo>(initialState)

  const refresh = useCallback(async () => {
    setInfo((previous) => ({ ...previous, status: 'loading', error: null }))
    const cached = readCache()
    try {
      const result = await fetchActiveTemplates(CLOUD_SEASON, cached?.etag)
      if (result.notModified) {
        if (!cached) throw new Error(cloudUi.templates.noCacheFor304)
        const etag = result.etag ?? cached.etag
        writeCache({ bundle: cached.bundle, etag })
        setInfo(fromBundle(cached.bundle, true, 'ready', etag))
        return
      }
      const etag = result.etag ?? result.bundle.etag ?? ''
      writeCache({ bundle: result.bundle, etag })
      setInfo(fromBundle(result.bundle, false, 'ready', etag))
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : cloudUi.templates.failed
      if (cached) setInfo({ ...fromBundle(cached.bundle, true, 'stale', cached.etag), error: message })
      else setInfo({ ...emptyInfo, status: 'error', error: message })
    }
  }, [])

  useEffect(() => {
    if (!cloudAutoEnabled) return
    void refresh()
    const onOnline = () => { void refresh() }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [refresh])

  return { ...info, refresh }
}