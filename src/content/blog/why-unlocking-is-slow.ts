import type { BlogPost } from './types'

export const whyUnlockingIsSlow: BlogPost = {
  slug: 'why-unlocking-takes-half-a-second',
  title: 'Why unlocking your vault takes half a second',
  description:
    'The short pause when you unlock LisaVault is deliberate. How Argon2id makes every guess at your master password expensive, and what it cannot protect.',
  date: '2026-10-21',
  author: 'The LisaVault team',
  tags: ['Encryption', 'Master password'],
  body: [
    {
      type: 'p',
      text: 'When you unlock LisaVault there is a short pause, about half a second on a laptop and sometimes longer on an older phone. We could make it instant. We have chosen not to, and this post explains why.',
    },
    { type: 'h2', text: 'The attack the pause is for' },
    {
      type: 'p',
      text: 'Signing in to a website is protected by the website: after a few wrong passwords it slows you down or locks the account. Encrypted data has no such guard. If someone ever obtains a copy of encrypted vault data, from a breach or from a stolen device, they do not need to ask anyone\'s permission to guess. They can try passwords on their own hardware, as fast as that hardware allows, for as long as they like.',
    },
    {
      type: 'p',
      text: 'The only defence against that is to make **every single guess expensive**. That is the job of the pause.',
    },
    { type: 'h2', text: 'Argon2id, and why memory matters' },
    {
      type: 'p',
      text: 'Your device turns your master password into keys using **Argon2id**, with 64 MiB of memory, 3 passes and 4 lanes, salted with your email address. Every guess an attacker makes has to repeat the same work.',
    },
    {
      type: 'p',
      text: 'The memory is the important part. Password-cracking rigs are built from graphics cards, which have thousands of small cores and can run a fast hash like SHA-256 billions of times a second. They do not have 64 MiB of fast memory for each of those cores. Requiring that much memory for every guess sharply limits how many guesses can run side by side, which takes away most of the hardware\'s advantage.',
    },
    { type: 'h2', text: 'What leaves your device' },
    {
      type: 'p',
      text: 'Your master password is never sent to us. From the Argon2id result your device derives two separate things:',
    },
    {
      type: 'ul',
      items: [
        'a key that unlocks your vault, which **stays on your device**, and',
        'a login hash, which is sent to us to prove it is you. We hash it again before storing it.',
      ],
    },
    { type: 'h2', text: 'The same settings for everyone' },
    {
      type: 'p',
      text: 'The Argon2id settings are built into every LisaVault app, and they are the same for every account. Your device never asks our server which settings to use. That matters: if a server could choose, a compromised server could quietly ask your device for much weaker settings and make your login hash easy to crack. With the settings fixed in the app, there is nothing for a server to change.',
    },
    { type: 'h2', text: 'What it cannot protect' },
    {
      type: 'note',
      text: 'Argon2id makes each guess expensive. It does not change how many guesses a weak password needs. A short or common master password can still be found; it just takes longer.',
    },
    { type: 'p', text: 'So the master password still matters:' },
    {
      type: 'ul',
      items: [
        'Use a **passphrase of four or five random words**. It is long, easy to type and easy to remember. The LisaVault generator makes these by default, from a list of 7,776 words.',
        'Make sure the words are chosen at random, not a phrase, a lyric or a quote.',
        'Never use your master password anywhere else.',
        'Keep your [Recovery Kit](/blog/forgot-your-master-password) safe, so that a forgotten passphrase is not the end of your vault.',
      ],
    },
    {
      type: 'p',
      text: 'One honest limit on all of this: LisaVault has not yet had an independent security audit. The full key-derivation details are on our [security page](/security).',
    },
  ],
}
