import { useEffect, useRef } from 'react'
import { useLocation, useMatch, useNavigate } from 'react-router-dom'
import { isOverlayOpen } from '@swhi/system-ui'
import {
  createWorkspaceClient,
  type SdkUserSummary,
  type WorkspaceClient,
} from '@swhi/system-sdk'
import { bindStandaloneTheme, bindWorkspaceTheme, shadcnAdapter } from '@swhi/system-theme-adapters'
import { useProduction } from '@/stores/production'
import { useEnterpriseArchiving } from '@/stores/enterprise-archiving'
import { setPmWorkspaceClient, useSystemHostStatus } from './host-status'
import {
  buildPmHostSyncPayload,
  usePmWorkspaceSync,
} from './pm-spotlight-and-sync'
import {
  checkProductionSession,
  getProductionCsrfToken,
  logoutProductionSession,
  redeemProductionLaunchTicket,
} from './production-api'
import { setEnterpriseUnauthorizedHandler } from './enterprise-api'

/**
 * Non-intrusive SWHI System SDK bridge for the full Production Management app.
 * Preserves 100% of original P01-P21 UI and functionality while syncing:
 *  - Dynamic SWHI System window title
 *  - Deep link navigation (`navigation.onOpenRoute`)
 *  - Bounded read-only active context (`context.publish`)
 *  - Light/Dark theme & reduced-motion preference from the desktop host
 *  - Unified System Spotlight commands (`spotlight.setCommands`) & Cmd/Ctrl+K forwarding (`spotlight.open`)
 */
export function SystemSdkBridge() {
  const navigate = useNavigate()
  const navigateRef = useRef(navigate)
  useEffect(() => {
    navigateRef.current = navigate
  }, [navigate])

  const location = useLocation()
  const locationPathRef = useRef(location.pathname)
  useEffect(() => {
    locationPathRef.current = location.pathname
  }, [location.pathname])

  const stageMatch = useMatch('/projects/:projectId/stages/:stageId/*')
  const matchedProjectId = stageMatch?.params.projectId
  const matchedStageId = stageMatch?.params.stageId
  const rawStageSubPath = stageMatch?.params['*'] ?? ''
  const matchedSubPath = /^tasks\/[^/]+/.test(rawStageSubPath)
    ? 'execution'
    : rawStageSubPath.split('/')[0] || 'overview'
  const data = useProduction((s) => s.data)
  const actorId = useProduction((s) => s.actorId)
  const recentIds = useProduction((s) => s.recentIds)
  const listSource = useProduction((s) => s.listSource)
  const serverProjects = useProduction((s) => s.serverProjects)
  const enterpriseMode = useEnterpriseArchiving((s) => s.mode)
  const enterpriseProjects = useEnterpriseArchiving((s) => s.projects)
  const selectedEnterpriseProject = useEnterpriseArchiving((s) => s.selectedProject)
  const hosted = useSystemHostStatus((s) => s.hosted)
  const connected = useSystemHostStatus((s) => s.connected)
  const businessAuth = useSystemHostStatus((s) => s.businessAuth)

  const clientRef = useRef<WorkspaceClient | null>(null)
  const lastTitleRef = useRef<string | null>(null)
  const lastContextRef = useRef<string | null>(null)
  const lastCommandsRef = useRef<string | null>(null)

  usePmWorkspaceSync({
    connected,
    businessAuthenticated: businessAuth === 'authenticated',
    client: clientRef.current,
  })

  useEffect(() => {
    const inIframe = typeof window !== 'undefined' && window.parent && window.parent !== window
    useSystemHostStatus.setState({ hosted: Boolean(inIframe) })
    if (inIframe) {
      const prod = useProduction.getState()
      if (prod.scenario !== 'normal') {
        useProduction.setState({ scenario: 'normal' })
      }
    }
    if (!inIframe) {
      // Standalone mode: follow system color-scheme & reduced-motion via unified Theme Adapter
      return bindStandaloneTheme({ adapter: shadcnAdapter() })
    }

    // Forward Cmd/Ctrl+K inside the app iframe directly to SWHI System Spotlight
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.isComposing ||
        event.defaultPrevented ||
        event.altKey ||
        event.shiftKey ||
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== 'k'
      ) {
        return
      }
      if (isOverlayOpen({ includeMenus: false })) return
      const client = clientRef.current
      if (!client) return
      event.preventDefault()
      event.stopPropagation()
      void client.spotlight.open().catch(() => {})
    }
    document.addEventListener('keydown', onKeyDown, true)

    const ac = new AbortController()
    let unsubRoute: (() => void) | null = null
    let unsubTheme: (() => void) | null = null
    let unsubLifecycle: (() => void) | null = null
    let unsubUserUpdated: (() => void) | null = null

    createWorkspaceClient({
      timeoutMs: 10_000,
      signal: ac.signal,
      autoReady: false,
      filesBridge: {
        baseUrl: '/api/v1/files-bridge',
        getCsrfToken: getProductionCsrfToken,
      },
    })
      .then(async (client) => {
        if (ac.signal.aborted) {
          client.dispose()
          return
        }
        clientRef.current = client
        setPmWorkspaceClient(client)
        const boot = await client.app.getBootInfo()
        unsubTheme = bindWorkspaceTheme(client, {
          adapter: shadcnAdapter(),
        })

        let userSummary: SdkUserSummary | null = null
        if (boot.capabilities.includes('session:summary')) {
          try {
            userSummary = await client.session.getUserSummary()
          } catch {
            userSummary = null
          }
          unsubUserUpdated = client.session.onUserUpdated?.((updated) => {
            if (ac.signal.aborted) return
            userSummary = updated
            useSystemHostStatus.setState((prev) => ({
              userSummary:
                prev.userSummary && prev.userSummary.id === updated.id
                  ? { ...prev.userSummary, ...updated }
                  : updated,
            }))
          }) ?? null
        }

        const canExchangeSession = boot.capabilities.includes('session:summary')
        useSystemHostStatus.setState({
          hosted: true,
          connected: true,
          businessAuth: canExchangeSession ? 'idle' : 'sdk_only',
          runtimeState: 'active',
          userSummary,
          capabilities: boot.capabilities,
        })

        // Signal app.ready AFTER userSummary & theme are synchronized so the first revealed frame
        // already displays the exact host employee identity (matching Files and App Factory).
        await client.app.ready()

        // Wire single-flight 401 re-authentication for all /api/v1/ext/* legacy clients
        // using the host SDK launch-ticket exchange (automatically rotates shared CsrfTokenStore).
        if (boot.capabilities.includes('session:summary')) {
          setEnterpriseUnauthorizedHandler(async () => {
            try {
              const issued = await client.session.getLaunchTicket()
              if (ac.signal.aborted) return false
              const redeemed = await redeemProductionLaunchTicket(issued.ticket)
              if (ac.signal.aborted) return false
              return Boolean(redeemed?.authenticated)
            } catch {
              return false
            }
          })
        }

        // ADR-011 + Fix 3: Establish real HttpOnly Production Management business session via Launch Assertion Ticket
        // Always force-verify platform status AND verify exact user.id + user.login consistency
        // so fast user switching NEVER reuses the previous user's business cookie.
        if (boot.capabilities.includes('session:summary')) {
          void (async () => {
            const existing = await checkProductionSession(true)
            if (ac.signal.aborted) return
            const identityMatches = Boolean(
              existing?.authenticated &&
                existing.user &&
                userSummary &&
                existing.user.id === userSummary.id &&
                existing.user.login === userSummary.login,
            )
            if (identityMatches && existing?.user) {
              const latest = useSystemHostStatus.getState().userSummary ?? userSummary
              useSystemHostStatus.setState({
                businessAuth: 'authenticated',
                userSummary: {
                  id: existing.user.id,
                  displayName: existing.user.displayName,
                  login: existing.user.login,
                  ...(latest?.enterpriseLogin ? { enterpriseLogin: latest.enterpriseLogin } : {}),
                  ...(latest?.avatar !== undefined ? { avatar: latest.avatar } : {}),
                  ...(latest?.avatarRevision !== undefined ? { avatarRevision: latest.avatarRevision } : {}),
                },
              })
              return
            }

            // If an authenticated cookie belonged to a different user, revoke & clear it immediately!
            if (existing?.authenticated) {
              await logoutProductionSession()
              if (ac.signal.aborted) return
            }

            try {
              const issued = await client.session.getLaunchTicket()
              if (ac.signal.aborted) return
              const redeemed = await redeemProductionLaunchTicket(issued.ticket)
              if (ac.signal.aborted) return
              if (redeemed?.authenticated && redeemed.user) {
                const latest = useSystemHostStatus.getState().userSummary ?? userSummary
                useSystemHostStatus.setState({
                  businessAuth: 'authenticated',
                  userSummary: {
                    id: redeemed.user.id,
                    displayName: redeemed.user.displayName,
                    login: redeemed.user.login,
                    ...(latest?.enterpriseLogin ? { enterpriseLogin: latest.enterpriseLogin } : {}),
                    ...(latest?.avatar !== undefined ? { avatar: latest.avatar } : {}),
                    ...(latest?.avatarRevision !== undefined ? { avatarRevision: latest.avatarRevision } : {}),
                  },
                })
              } else {
                useSystemHostStatus.setState({ businessAuth: 'sdk_only' })
              }
            } catch {
              if (!ac.signal.aborted) {
                useSystemHostStatus.setState({ businessAuth: 'sdk_only' })
              }
            }
          })()
        }

        if (
          boot.initialRoute &&
          boot.initialRoute !== '/' &&
          boot.initialRoute !== locationPathRef.current
        ) {
          navigateRef.current(boot.initialRoute, { replace: true })
        }

        unsubLifecycle = client.lifecycle.onStateChange((state) => {
          useSystemHostStatus.setState({ runtimeState: state })
        })

        unsubRoute = client.navigation.onOpenRoute((route) => {
          if (route && route.startsWith('/')) {
            navigateRef.current(route)
          }
        })
      })
      .catch(() => {
        if (!ac.signal.aborted) {
          useSystemHostStatus.setState({
            hosted: true,
            connected: false,
            businessAuth: 'sdk_only',
            userSummary: null,
          })
        }
      })

    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      ac.abort()
      setEnterpriseUnauthorizedHandler(null)
      unsubRoute?.()
      unsubTheme?.()
      unsubLifecycle?.()
      unsubUserUpdated?.()
      clientRef.current?.dispose()
      clientRef.current = null
      setPmWorkspaceClient(null)
      lastTitleRef.current = null
      lastContextRef.current = null
      lastCommandsRef.current = null
      useSystemHostStatus.setState({
        connected: false,
        businessAuth: 'idle',
        userSummary: null,
        capabilities: [],
      })
    }
  }, [])

  // Sync window title, read-only context, and unified System Spotlight commands cleanly
  useEffect(() => {
    const client = clientRef.current
    if (!connected || !client) return

    const { title, context, commands } = buildPmHostSyncPayload({
      hosted,
      businessAuthenticated: businessAuth === 'authenticated',
      pathname: location.pathname,
      projectId: matchedProjectId,
      stageId: matchedStageId,
      subPath: matchedSubPath,
      data,
      actorId,
      recentIds,
      listSource,
      serverProjects,
      enterpriseMode,
      enterpriseProjects,
      selectedEnterpriseProject,
    })

    if (lastTitleRef.current !== title) {
      lastTitleRef.current = title
      void client.window.setTitle(title).catch(() => {})
    }

    const serializedCtx = JSON.stringify(context)
    if (lastContextRef.current !== serializedCtx) {
      lastContextRef.current = serializedCtx
      void client.context.publish(context).catch(() => {})
    }

    const serializedCmds = JSON.stringify(commands)
    if (lastCommandsRef.current !== serializedCmds) {
      lastCommandsRef.current = serializedCmds
      void client.spotlight.setCommands(commands).catch(() => {})
    }
  }, [
    hosted,
    connected,
    businessAuth,
    location.pathname,
    matchedProjectId,
    matchedStageId,
    matchedSubPath,
    data,
    actorId,
    recentIds,
    listSource,
    serverProjects,
    enterpriseMode,
    enterpriseProjects,
    selectedEnterpriseProject,
  ])

  return null
}
