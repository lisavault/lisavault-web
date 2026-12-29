import { useState } from 'react'
import { Check, Copy, Download, Printer } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { env } from '@/config/env'
import { copyText } from '@/lib/clipboard'
import { formatDate } from '@/lib/utils'

/**
 * The Recovery Kit, shown exactly once.
 *
 * This screen is the entire safety net for a zero-knowledge product, so it is designed
 * to be hard to skip past and easy to act on. Print, download and copy are all one
 * click, and the "I've saved it" confirmation is a separate deliberate step.
 *
 * If someone loses both this and their master password, their vault is unrecoverable —
 * by them and by us. The copy says that plainly rather than burying it.
 */

export function RecoveryKitCard({
  recoveryCode,
  email,
}: {
  recoveryCode: string
  email: string
}) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    await copyText(recoveryCode, 'Recovery code')
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  const handleDownload = () => {
    const contents = [
      `${env.brandName.toUpperCase()} RECOVERY KIT`,
      '='.repeat(46),
      '',
      `Account:  ${email}`,
      `Created:  ${formatDate(new Date())}`,
      '',
      'RECOVERY CODE',
      recoveryCode,
      '',
      '-'.repeat(46),
      'WHAT THIS IS',
      '',
      'This code can unlock your vault if you forget your master',
      'password. It is the only way back in.',
      '',
      `${env.brandName} never receives this code and cannot recover it for`,
      'you. If you lose both this code and your master password,',
      'your vault cannot be opened by anyone, including us.',
      '',
      'KEEP IT SAFE',
      '',
      '  - Print it and store it somewhere physically secure.',
      '  - Do not save it in the vault it protects.',
      '  - Do not email it to yourself.',
      '  - Anyone who has this code can open your vault.',
      '',
      `Recover at: ${env.siteUrl}/recover`,
      '',
    ].join('\n')

    const blob = new Blob([contents], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${env.brandName}-recovery-kit.txt`
    link.click()
    URL.revokeObjectURL(url)
  }

  const groups = recoveryCode.split('-')

  return (
    <div className="space-y-5">
      {/* The code itself. Monospace, generously spaced, grouped for transcription. */}
      <div className="rounded-2xl border-2 border-dashed border-brand/40 bg-brand-soft/40 p-5">
        <div className="mb-3 text-caption font-semibold tracking-widest text-brand uppercase">
          Your recovery code
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 font-mono text-body font-semibold tracking-wide text-fg sm:text-lg">
          {groups.map((group, index) => (
            <span key={`${group}-${index}`} className="flex items-center gap-2">
              <span className="rounded-md bg-surface/70 px-2 py-1">{group}</span>
              {index < groups.length - 1 && <span className="text-subtle">–</span>}
            </span>
          ))}
        </div>
      </div>

      {/* One column on very narrow phones: three nowrap buttons overflowed at ≤340 px — on the one screen that must not fail (audit 2026-12-28). */}
      <div className="no-print grid grid-cols-1 gap-2 min-[360px]:grid-cols-3">
        <Button
          variant="secondary"
          onClick={handleDownload}
          icon={<Download className="size-4" />}
        >
          Download
        </Button>
        <Button
          variant="secondary"
          onClick={() => window.print()}
          icon={<Printer className="size-4" />}
        >
          Print
        </Button>
        <Button
          variant="secondary"
          onClick={handleCopy}
          icon={copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>

      <div className="space-y-2.5 rounded-xl border border-warning/25 bg-warning-soft p-4 text-secondary leading-relaxed">
        <p className="font-medium text-fg">This is the only copy.</p>
        <ul className="space-y-1.5 text-muted">
          <li>
            We never receive this code, so we can't email it to you later or recover it
            on your behalf.
          </li>
          <li>
            Lose both this and your master password, and your vault can't be opened —
            not by you, not by us.
          </li>
          <li>Store it somewhere physical. Don't keep it in the vault it protects.</li>
        </ul>
      </div>
    </div>
  )
}
