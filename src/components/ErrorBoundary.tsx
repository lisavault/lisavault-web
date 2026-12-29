import { Component, type ErrorInfo, type ReactNode } from 'react'

/**
 * Top-level error boundary.
 *
 * Without one, any throw during render or commit unmounts the whole tree and leaves a
 * blank white page — which for a password manager is indistinguishable from "the
 * service is down" and sends people off to reset passwords they didn't need to reset.
 *
 * Two deliberate choices:
 *
 *   - The message shown is generic. Error text can carry fragments of whatever was
 *     being rendered, and this app renders decrypted vault data. Details go to the
 *     console for the user's own devtools, never onto the page.
 *   - "Lock and reload" is offered alongside plain reload. If the app is in a broken
 *     state, dropping the in-memory vault key is the safe thing to do, and it also
 *     clears the most likely class of bad state.
 */

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  /** Kept for the development-only detail panel. Never rendered in production. */
  error: Error | null
  componentStack: string | null
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null, componentStack: null }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // In production this is console-only and never rendered: this app has decrypted
    // vault contents in memory, and error text is an easy way to put them on screen
    // by accident. In development the same detail is shown inline, because "check the
    // console" is a bad answer when the page you are debugging is the one that broke.
    console.error('[lisavault] unhandled UI error:', error, info.componentStack)
    this.setState({ componentStack: info.componentStack ?? null })
  }

  private handleReload = (): void => {
    window.location.reload()
  }

  private handleLockAndReload = (): void => {
    // Best-effort: drop any remembered device key, then reload to a locked vault.
    void import('@/lib/storage/device-key')
      .then((module) => module.forgetVaultKey())
      .catch(() => {})
      .finally(() => window.location.reload())
  }

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children

    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-5 py-10">
        <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-7 text-center">
          <h1 className="text-lg font-semibold text-fg">Something went wrong</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            The app hit an unexpected error and stopped. Your vault is unaffected —
            nothing is saved or changed by this, and your data is still encrypted on our
            servers exactly as it was.
          </p>

          <div className="mt-6 flex flex-col gap-2">
            <button
              onClick={this.handleReload}
              className="h-10 rounded-xl bg-brand-solid px-4 text-sm font-medium text-brand-fg hover:bg-brand-hover"
            >
              Reload the page
            </button>
            <button
              onClick={this.handleLockAndReload}
              className="h-10 rounded-xl border border-border px-4 text-sm text-fg hover:bg-raised"
            >
              Lock my vault and reload
            </button>
          </div>

          <p className="mt-5 text-caption text-subtle">
            If this keeps happening, your browser console has the details.
          </p>
        </div>

        {/* Development only — stripped from production builds by the bundler, so the
            error text can never reach a real user's screen. */}
        {import.meta.env.DEV && this.state.error && (
          <details
            open
            className="mt-5 w-full max-w-3xl rounded-xl border border-danger/25 bg-danger-soft/40 p-4 text-left"
          >
            <summary className="cursor-pointer text-secondary font-medium text-danger">
              Developer details (dev build only)
            </summary>
            <pre className="mt-3 max-h-64 overflow-auto font-mono text-caption leading-relaxed whitespace-pre-wrap text-fg">
              {this.state.error.name}: {this.state.error.message}
              {this.state.error.stack ? `\n\n${this.state.error.stack}` : ''}
              {this.state.componentStack ? `\n\nComponent stack:${this.state.componentStack}` : ''}
            </pre>
          </details>
        )}
      </div>
    )
  }
}
