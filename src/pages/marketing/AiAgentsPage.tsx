import { useState } from 'react'
import { Check, Copy, ExternalLink, EyeOff, FolderLock, Hand, ScrollText, Terminal } from 'lucide-react'
import { Link } from 'react-router-dom'

import { AgentDemo } from '@/components/marketing/AgentDemo'
import { Card } from '@/components/ui/surface'
import { env } from '@/config/env'
import { MarketingLayout, Section, SectionHeading } from './MarketingLayout'

/**
 * /ai-agents — the command-line tool and MCP server (`@lisavault/cli`).
 *
 * 🔴 Public claims. Everything here was tested with a real agent on 2026-12-29. Keep the
 * "What it does not do" section: masking hides values, not facts about them, and a program
 * running as you can read your files. Windows has no approval window, so agents are refused
 * there — say so, as /downloads says iOS is not built.
 */

const INSTALL = `npm install -g ${env.cliPackage}`

const PROMISES = [
  {
    icon: EyeOff,
    title: 'The agent never sees the secret',
    body: 'It asks for a program to run with lv://Production DB/password. The program gets the real value; the agent gets the output with the secret replaced by <concealed by LisaVault>.',
  },
  {
    icon: FolderLock,
    title: 'One folder, nothing else',
    body: 'Each agent is given one folder. It can find those items by name and field, and nothing outside the folder exists as far as it can tell.',
  },
  {
    icon: Hand,
    title: 'You approve every use',
    body: 'A LisaVault window opens on your computer for each request: Deny, Allow once or Allow 1 hour. Deny is the default, and no answer in two minutes means no.',
  },
  {
    icon: ScrollText,
    title: 'Every use is logged',
    body: 'Requests are written to a tamper-evident log on your computer, and each use appears in your LisaVault security log: which agent, what kind of use, how many secrets. Never an item name or a value.',
  },
]

function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex items-center gap-2 rounded-xl border border-border bg-sunken/70 py-2 pr-2 pl-4 font-mono text-secondary text-fg">
      <span className="text-subtle select-none" aria-hidden>$</span>
      <code className="min-w-0 flex-1 truncate">{command}</code>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(command).then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          })
        }}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 font-sans text-caption text-muted transition-colors hover:bg-raised hover:text-fg"
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}

function Code({ children }: { children: string }) {
  return (
    <pre className="overflow-x-auto rounded-xl border border-border bg-sunken/70 p-4 font-mono text-caption leading-relaxed text-fg">
      {children}
    </pre>
  )
}

export default function AiAgentsPage() {
  return (
    <MarketingLayout>
      <Section>
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div className="space-y-5">
            <div className="text-secondary font-medium tracking-widest text-brand uppercase">AI agents &amp; developers</div>
            <h1 className="text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
              Let AI agents use your secrets without ever seeing them
            </h1>
            <p className="text-lead leading-relaxed text-muted">
              Claude Code, Cursor and other AI coding agents can run your migrations, deploys and API
              calls with real credentials, while the passwords stay out of the conversation, out of the
              model and out of your shell history.
            </p>
            <CopyCommand command={INSTALL} />
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-secondary">
              <a href={env.cliNpmUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
                npm package <ExternalLink className="size-3.5" />
              </a>
              <a href={env.cliRepoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
                Source on GitHub (MIT) <ExternalLink className="size-3.5" />
              </a>
              <Link to="/signup" className="font-medium text-brand hover:underline">Free account →</Link>
            </div>
            <p className="text-secondary text-subtle">Tested with Claude Code; any agent that supports MCP, such as Cursor or Claude Desktop, can connect. Needs Node.js 20 or later.</p>
          </div>
          <AgentDemo />
        </div>
      </Section>

      <div className="border-y border-border bg-sunken/40">
        <Section>
          <SectionHeading eyebrow="How it stays safe" title="Built so the model is never handed a password" />
          <div className="mt-12 grid gap-6 sm:grid-cols-2">
            {PROMISES.map((item) => (
              <Card key={item.title} className="p-6">
                <span className="flex size-10 items-center justify-center rounded-xl bg-brand-soft text-brand-on-soft">
                  <item.icon className="size-5" />
                </span>
                <h3 className="mt-4 text-body font-semibold text-fg">{item.title}</h3>
                <p className="mt-2 text-body leading-relaxed text-muted">{item.body}</p>
              </Card>
            ))}
          </div>
        </Section>
      </div>

      <Section>
        <SectionHeading eyebrow="Set up in two minutes" title="Connect an agent" />
        <ol className="mt-10 space-y-8">
          <li className="space-y-3">
            <h3 className="text-body font-semibold text-fg">1. Make a folder for the agent</h3>
            <p className="text-body leading-relaxed text-muted">
              In LisaVault, create a folder such as &ldquo;AI agents&rdquo; and put in it only the logins
              the agent needs. A shared folder gives the strongest limit: the agent then holds only that
              folder&rsquo;s key.
            </p>
          </li>
          <li className="space-y-3">
            <h3 className="text-body font-semibold text-fg">2. Sign in and give the agent that folder</h3>
            <Code>{`eval "$(lisavault login --email you@example.com)"
lisavault agent add "Claude Code" --folder "AI agents"`}</Code>
            <p className="text-body leading-relaxed text-muted">
              It asks for your master password and prints the line that connects the agent, for example{' '}
              <code className="font-mono text-secondary text-fg">claude mcp add lisavault …</code>, or a
              block for Cursor and Claude Desktop. The agent&rsquo;s key is shown once; access ends after
              30 days unless you choose otherwise.
            </p>
          </li>
          <li className="space-y-3">
            <h3 className="text-body font-semibold text-fg">3. Ask the agent to do the work</h3>
            <p className="text-body leading-relaxed text-muted">
              &ldquo;Run the database migration with the production password.&rdquo; The agent finds the
              item, asks to run the command, you click Allow once, and it reads the result with the
              password concealed.
            </p>
            <Code>{`lisavault agent list
lisavault agent log                 # every request on this computer
lisavault agent remove "Claude Code"`}</Code>
          </li>
        </ol>
      </Section>

      <div className="border-y border-border bg-sunken/40">
        <Section>
          <SectionHeading
            eyebrow="Without an agent"
            title="Secrets for your scripts, not your .env files"
            description="The same tool works on its own. Write references instead of values, and LisaVault fills them in when the program starts."
          />
          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            <div className="space-y-3">
              <h3 className="flex items-center gap-2 text-body font-semibold text-fg">
                <Terminal className="size-4 text-brand" aria-hidden /> Run a program
              </h3>
              <Code>{`# .env
DATABASE_URL=lv://Production DB/password
STRIPE_KEY=lv://Stripe/field:secret-key

lisavault run --env-file .env -- npm start`}</Code>
            </div>
            <div className="space-y-3">
              <h3 className="flex items-center gap-2 text-body font-semibold text-fg">
                <Terminal className="size-4 text-brand" aria-hidden /> Fill a config, read a code
              </h3>
              <Code>{`lisavault inject -i config.tpl -o config.yml
lisavault totp "GitHub"
lisavault list --search github   # names only`}</Code>
            </div>
          </div>
        </Section>
      </div>

      <Section>
        <SectionHeading eyebrow="Plainly" title="What it does not do" />
        <ul className="mt-8 max-w-3xl space-y-4 text-body leading-relaxed text-muted">
          <li>
            <span className="font-medium text-fg">Concealing hides values, not facts about them.</span>{' '}
            A program you allow can still work something out from a secret, such as its length, and print
            that. Only allow commands you asked for.
          </li>
          <li>
            <span className="font-medium text-fg">It is not protection against malware on your account.</span>{' '}
            A program already running as you can read your files, including the agent&rsquo;s settings.
            LisaVault keeps secrets out of the AI conversation and limits what the agent can ask for.
          </li>
          <li>
            <span className="font-medium text-fg">The approval window needs macOS, or Linux with zenity.</span>{' '}
            On Windows there is no window yet, so agent requests are refused. The command line itself
            works everywhere Node.js does.
          </li>
          <li>
            <span className="font-medium text-fg">Everything is decrypted on your computer.</span>{' '}
            The tool uses the same open-source encryption as every LisaVault app. See{' '}
            <Link to="/security" className="text-brand hover:underline">what our server can and cannot see</Link>.
          </li>
        </ul>
      </Section>
    </MarketingLayout>
  )
}
