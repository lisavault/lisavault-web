import { Bot, ShieldCheck } from 'lucide-react'

/**
 * A still picture of an AI agent using a secret through LisaVault: the agent's request, the
 * approval window on the person's computer, and the output the agent gets back.
 *
 * 🔴 Every line here is what the real tool says or does (tested with a real agent on
 * 2026-12-29) — the tool names, the buttons, `<concealed by LisaVault>`. Do not dress it up
 * with behaviour the tool does not have.
 */
export function AgentDemo() {
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xl shadow-black/10">
      {/* Window chrome */}
      <div className="flex items-center gap-2 border-b border-border bg-sunken/60 px-4 py-2.5">
        <span aria-hidden className="size-2.5 rounded-full bg-border-strong" />
        <span aria-hidden className="size-2.5 rounded-full bg-border-strong" />
        <span aria-hidden className="size-2.5 rounded-full bg-border-strong" />
        <span className="ml-2 font-mono text-caption text-subtle">AI coding agent · terminal</span>
      </div>

      <div className="space-y-4 p-5 font-mono text-caption leading-relaxed">
        {/* The agent's request */}
        <div className="flex gap-3">
          <Bot className="mt-0.5 size-4 shrink-0 text-subtle" aria-hidden />
          <div className="min-w-0 text-muted">
            <div className="text-fg">run_with_secrets</div>
            <div className="break-words">command: npm run migrate</div>
            <div className="break-words">
              env: DATABASE_URL = <span className="text-brand">lv://Production DB/password</span>
            </div>
          </div>
        </div>

        {/* The approval window on the person's computer */}
        <div className="rounded-xl border border-border bg-raised p-4 font-sans">
          <div className="flex items-center gap-2 text-secondary font-semibold text-fg">
            <ShieldCheck className="size-4 text-brand" aria-hidden />
            LisaVault
          </div>
          <p className="mt-2 text-secondary leading-relaxed text-muted">
            <span className="text-fg">Claude Code</span> wants to run a program with 1 secret:
            Production DB · password.
          </p>
          <div className="mt-3 flex flex-wrap gap-2" aria-hidden>
            <span className="rounded-lg border border-border px-3 py-1 text-caption text-muted">Deny</span>
            <span className="rounded-lg border border-border px-3 py-1 text-caption text-muted">Allow 1 hour</span>
            <span className="rounded-lg bg-brand-solid px-3 py-1 text-caption font-medium text-brand-fg">Allow once</span>
          </div>
        </div>

        {/* What the agent gets back */}
        <div className="rounded-xl bg-sunken/70 p-4 text-muted">
          <div className="text-subtle">exit code: 0</div>
          <div>Connecting to postgres://app:<span className="text-success">&lt;concealed by LisaVault&gt;</span>@db…</div>
          <div>Migrations applied: 3</div>
        </div>
      </div>
    </div>
  )
}
