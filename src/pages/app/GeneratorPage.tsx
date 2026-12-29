import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, History, RefreshCw, Sparkles } from 'lucide-react'

import { StrengthMeter } from '@/components/security/StrengthMeter'
import { Button, IconButton } from '@/components/ui/button'
import { Checkbox, Slider, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls'
import { Field, Input } from '@/components/ui/field'
import { Badge, Card, CardBody, CardHeader, Separator } from '@/components/ui/surface'
import { copySecret } from '@/lib/clipboard'
import { relativeTime } from '@/lib/utils'
import {
  DEFAULT_PASSPHRASE_OPTIONS,
  DEFAULT_PASSWORD_OPTIONS,
  generatePassphrase,
  generatePassword,
  generateUsername,
  passphraseEntropy,
  passwordEntropy,
  type PassphraseOptions,
  type PasswordOptions,
} from '@/lib/security/generator'
import { useSessionStore } from '@/stores/session'

/**
 * The password generator.
 *
 * Passphrase is the first tab, deliberately. Random character strings are stronger per
 * character, but people have to type them on phones, read them over the phone, and
 * occasionally remember them — and a five-word passphrase at 65 bits is already past
 * anything brute force will touch. Defaulting to the usable option is how you get
 * people to actually stop reusing "Sharma@123".
 *
 * The entropy figure is real (log2 of the search space), not a vague "strong" label,
 * and history stays in memory only — a generator that persisted every password it ever
 * produced would be its own liability.
 */
export default function GeneratorPage() {
  const clipboardSeconds = useSessionStore((s) => s.profile?.prefs?.clipboardClearSeconds ?? 30)

  const [tab, setTab] = useState('passphrase')
  const [value, setValue] = useState('')
  const [copied, setCopied] = useState(false)
  const [history, setHistory] = useState<{ value: string; at: string }[]>([])

  const [passwordOptions, setPasswordOptions] = useState<PasswordOptions>(DEFAULT_PASSWORD_OPTIONS)
  const [passphraseOptions, setPassphraseOptions] =
    useState<PassphraseOptions>(DEFAULT_PASSPHRASE_OPTIONS)

  const regenerate = useCallback(() => {
    const next =
      tab === 'password'
        ? generatePassword(passwordOptions)
        : tab === 'passphrase'
          ? generatePassphrase(passphraseOptions)
          : generateUsername('word')

    setValue(next)
    setCopied(false)
    setHistory((previous) => [{ value: next, at: new Date().toISOString() }, ...previous].slice(0, 15))
  }, [tab, passwordOptions, passphraseOptions])

  // Regenerate whenever the options change, so the preview always matches the controls.
  useEffect(() => {
    regenerate()
  }, [regenerate])

  const entropy =
    tab === 'password'
      ? passwordEntropy(passwordOptions)
      : tab === 'passphrase'
        ? passphraseEntropy(passphraseOptions)
        : 0

  const copy = async () => {
    await copySecret(value, 'Password', clipboardSeconds)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-5 sm:p-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-fg">Generator</h1>
        <p className="text-sm text-muted">
          Every value comes from your browser's cryptographic random source, and never
          leaves this device.
        </p>
      </header>

      {/* the output */}
      <Card className="overflow-hidden">
        <div className="bg-raised/60 p-5">
          <div className="flex items-start gap-3">
            <output className="min-w-0 flex-1 font-mono text-lg leading-relaxed break-all text-fg select-all sm:text-xl">
              {value || '—'}
            </output>
            <div className="flex shrink-0 gap-1">
              <IconButton label="Generate another" onClick={regenerate} variant="secondary">
                <RefreshCw className="size-4" />
              </IconButton>
              <IconButton label="Copy" onClick={copy} variant="secondary">
                {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
              </IconButton>
            </div>
          </div>

          {tab !== 'username' && (
            <div className="mt-4 space-y-2">
              <StrengthMeter password={value} showFeedback={false} />
              <div className="flex items-center gap-2">
                <Badge tone={entropy >= 80 ? 'success' : entropy >= 60 ? 'accent' : 'warning'}>
                  {entropy} bits of entropy
                </Badge>
                <span className="text-caption text-subtle">
                  {entropy >= 80
                    ? 'Far beyond brute force.'
                    : entropy >= 60
                      ? 'Strong for any online account.'
                      : 'Fine for low-value accounts — go longer for anything that matters.'}
                </span>
              </div>
            </div>
          )}
        </div>

        <Separator />

        <CardBody>
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="mb-5">
              <TabsTrigger value="passphrase">Passphrase</TabsTrigger>
              <TabsTrigger value="password">Password</TabsTrigger>
              <TabsTrigger value="username">Username</TabsTrigger>
            </TabsList>

            <TabsContent value="passphrase" className="space-y-5">
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-secondary font-medium text-fg">Words</span>
                  <span className="font-mono text-sm tabular-nums text-muted">
                    {passphraseOptions.words}
                  </span>
                </div>
                <Slider
                  label="Number of words"
                  value={passphraseOptions.words}
                  onValueChange={(words) => setPassphraseOptions((o) => ({ ...o, words }))}
                  min={3}
                  max={10}
                />
                <p className="text-caption text-subtle">
                  Drawn from the 7,776-word EFF list — 12.9 bits each, and every word is
                  easy to read aloud.
                </p>
              </div>

              <Field label="Separator">
                <Input
                  value={passphraseOptions.separator}
                  onChange={(e) =>
                    setPassphraseOptions((o) => ({ ...o, separator: e.target.value.slice(0, 3) }))
                  }
                  className="h-10 w-24 text-center font-mono"
                  maxLength={3}
                />
              </Field>

              <div className="space-y-3">
                <Checkbox
                  checked={passphraseOptions.capitalize}
                  onCheckedChange={(capitalize) =>
                    setPassphraseOptions((o) => ({ ...o, capitalize }))
                  }
                  label="Capitalise each word"
                />
                <Checkbox
                  checked={passphraseOptions.includeNumber}
                  onCheckedChange={(includeNumber) =>
                    setPassphraseOptions((o) => ({ ...o, includeNumber }))
                  }
                  label="Include a number"
                  description="Satisfies sites that insist on a digit."
                />
              </div>
            </TabsContent>

            <TabsContent value="password" className="space-y-5">
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-secondary font-medium text-fg">Length</span>
                  <span className="font-mono text-sm tabular-nums text-muted">
                    {passwordOptions.length}
                  </span>
                </div>
                <Slider
                  label="Password length"
                  value={passwordOptions.length}
                  onValueChange={(length) => setPasswordOptions((o) => ({ ...o, length }))}
                  min={8}
                  max={64}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Checkbox
                  checked={passwordOptions.uppercase}
                  onCheckedChange={(uppercase) => setPasswordOptions((o) => ({ ...o, uppercase }))}
                  label="Uppercase (A–Z)"
                />
                <Checkbox
                  checked={passwordOptions.lowercase}
                  onCheckedChange={(lowercase) => setPasswordOptions((o) => ({ ...o, lowercase }))}
                  label="Lowercase (a–z)"
                />
                <Checkbox
                  checked={passwordOptions.numbers}
                  onCheckedChange={(numbers) => setPasswordOptions((o) => ({ ...o, numbers }))}
                  label="Numbers (0–9)"
                />
                <Checkbox
                  checked={passwordOptions.symbols}
                  onCheckedChange={(symbols) => setPasswordOptions((o) => ({ ...o, symbols }))}
                  label="Symbols (!@#$…)"
                />
              </div>

              <Separator />

              <div className="space-y-3">
                <Checkbox
                  checked={passwordOptions.avoidAmbiguous}
                  onCheckedChange={(avoidAmbiguous) =>
                    setPasswordOptions((o) => ({ ...o, avoidAmbiguous }))
                  }
                  label="Avoid look-alike characters"
                  description="Leaves out l, I, 1, O and 0 — worth it if you'll ever type this from a screen."
                />
                <Checkbox
                  checked={passwordOptions.requireEach}
                  onCheckedChange={(requireEach) =>
                    setPasswordOptions((o) => ({ ...o, requireEach }))
                  }
                  label="Use at least one of each selected type"
                  description="Keeps sites happy that demand a symbol."
                />
              </div>
            </TabsContent>

            <TabsContent value="username" className="space-y-4">
              <p className="text-secondary leading-relaxed text-muted">
                A distinct username per site means a leak from one can't be linked to
                your accounts elsewhere.
              </p>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  onClick={() => setValue(generateUsername('word'))}
                  icon={<Sparkles className="size-4" />}
                >
                  Word-based
                </Button>
                <Button variant="secondary" onClick={() => setValue(generateUsername('random'))}>
                  Random letters
                </Button>
              </div>
            </TabsContent>
          </Tabs>
        </CardBody>
      </Card>

      {history.length > 1 && (
        <Card>
          <CardHeader
            title="This session"
            description="Held in memory only, and gone the moment you lock or close the tab."
            action={
              <Button variant="ghost" size="sm" onClick={() => setHistory([])}>
                Clear
              </Button>
            }
          />
          <CardBody className="pt-3">
            <ul className="space-y-1">
              {history.slice(1).map((entry, index) => (
                <li
                  key={`${entry.at}-${index}`}
                  className="group flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-raised"
                >
                  <History className="size-3.5 shrink-0 text-subtle" />
                  <span className="min-w-0 flex-1 truncate font-mono text-secondary text-muted">
                    {entry.value}
                  </span>
                  <span className="shrink-0 text-caption text-subtle">
                    {relativeTime(entry.at)}
                  </span>
                  <IconButton
                    label="Copy"
                    className="size-7 opacity-0 group-hover:opacity-100"
                    onClick={() => void copySecret(entry.value, 'Password', clipboardSeconds)}
                  >
                    <Copy className="size-3" />
                  </IconButton>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}
    </div>
  )
}
