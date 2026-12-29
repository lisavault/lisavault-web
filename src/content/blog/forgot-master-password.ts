import type { BlogPost } from './types'

export const forgotMasterPassword: BlogPost = {
  slug: 'forgot-your-master-password',
  title: 'What happens if you forget your master password',
  description:
    'Most zero-knowledge password managers cannot help if you forget your master password. How our Recovery Kit gives you a way back in that we still cannot use.',
  date: '2026-08-24',
  author: 'The LisaVault team',
  tags: ['Recovery', 'Encryption'],
  body: [
    {
      type: 'p',
      text: 'In a zero-knowledge password manager, the company never holds the key to your vault. That is what makes it safe. It is also why the usual answer to "I forgot my master password" is a hard one: your data is gone. A reset link cannot help, because there is nothing on the server that a reset could unlock.',
    },
    {
      type: 'p',
      text: 'That answer is honest, but we do not think it has to be final. LisaVault gives you a second way into your vault that we still cannot use ourselves: the **Recovery Kit**. This post explains how it works, and what it cannot do.',
    },
    { type: 'h2', text: 'How your vault is locked' },
    {
      type: 'p',
      text: 'When you create an account, your device makes a random 256-bit **vault key**. Every item you save is encrypted with it (AES-256-GCM) before it leaves your device.',
    },
    {
      type: 'p',
      text: 'The vault key itself is never stored as it is. It is stored **wrapped**, that is, encrypted, twice:',
    },
    {
      type: 'ul',
      items: [
        'once with a key your device derives from your master password, and',
        'once with a key your device derives from your Recovery Kit.',
      ],
    },
    {
      type: 'p',
      text: 'Both wrapped copies sit on our server, and both are useless to us. Opening either one needs something only you hold.',
    },
    { type: 'h2', text: 'What the Recovery Kit is' },
    {
      type: 'p',
      text: 'The Recovery Kit is a code of 160 random bits, shown to you once when you create your account. It is written in groups starting with `BS1-`, using letters chosen so that easily confused ones (I, L, O and U) never appear.',
    },
    {
      type: 'p',
      text: 'We never receive the code. From it, your device derives two separate values. The first is a key that unwraps your vault key; it never leaves your device. The second is a verifier that our server stores, hashed again, and checks only to decide whether a recovery attempt may continue. Knowing the verifier tells nobody anything about the key.',
    },
    { type: 'h2', text: 'How recovery works' },
    {
      type: 'ol',
      items: [
        'You enter your email address, and we email you a one-time code.',
        'You enter that code **and** your Recovery Kit. Your device uses the kit to unwrap your vault key.',
        'You choose a new master password. Your device wraps the same vault key again under it.',
        'You are given a **new** Recovery Kit. The one you just used stops working.',
      ],
    },
    {
      type: 'p',
      text: 'Nothing in your vault is re-encrypted. Your items stay exactly as they were; only the 32-byte vault key is wrapped again. It is the same reason a master password change takes a moment rather than minutes.',
    },
    { type: 'h2', text: 'Why it needs both the code and the kit' },
    {
      type: 'p',
      text: 'Each factor alone would be a weakness. If an emailed code were enough, anyone who got into your email could take over your vault. If the kit alone were enough, anyone who found your printout could. Requiring both means an attacker needs your inbox and your kit at the same time.',
    },
    { type: 'h2', text: 'What it cannot do' },
    {
      type: 'note',
      text: 'If you lose both your master password and your Recovery Kit, your vault cannot be opened, by you or by us. There is no back door, because a back door for us would also be a back door for anyone who broke into us.',
    },
    { type: 'p', text: 'A few practical rules follow from that:' },
    {
      type: 'ul',
      items: [
        'Keep the kit somewhere you would keep a passport: printed, or written down, and stored safely.',
        'Do not keep it only inside your vault. If you are locked out of the vault, you are locked out of the kit too.',
        'A screenshot in your phone gallery is easy to lose and easy for others to find. Paper is better.',
        'Changing your master password also issues a new Recovery Kit, so always keep the latest one.',
        'We cannot send you your kit again, because we never had it. While you are signed in, you can create a new one in Settings.',
      ],
    },
    {
      type: 'p',
      text: 'Recovery without anyone holding a spare key is the reason LisaVault exists. The full details of our encryption, including what we can and cannot see, are on our [security page](/security).',
    },
  ],
}
