import type { BlogPost } from './types'

export const whatTheServerCanSee: BlogPost = {
  slug: 'what-your-password-manager-can-see',
  title: 'What your password manager can see',
  description:
    'Zero-knowledge means your passwords are encrypted. It does not always mean everything is. What a password manager server can still read, and what ours can.',
  date: '2026-09-16',
  author: 'The LisaVault team',
  tags: ['Privacy', 'Encryption'],
  body: [
    {
      type: 'p',
      text: '"Zero-knowledge" means the company running a password manager cannot read your passwords. It does not always mean the company cannot read anything. The difference matters, and it is worth knowing which kind you use.',
    },
    { type: 'h2', text: 'Encrypted passwords, readable lists' },
    {
      type: 'p',
      text: 'Some password managers encrypt the secret parts of each item, such as the password and notes, but store other parts in readable form. The website address is the common one.',
    },
    {
      type: 'p',
      text: 'In 2022 a well-known password manager disclosed a breach in which attackers copied customer vault backups. The passwords in them were encrypted. Many of the website addresses were not.',
    },
    {
      type: 'p',
      text: 'A list of the sites you have accounts with is sensitive on its own. It shows which bank you use, which investment apps, which health services. It tells an attacker exactly whose login page to imitate in a phishing email, and it tells them who is worth the effort of trying to crack.',
    },
    { type: 'h2', text: 'How LisaVault stores an item' },
    {
      type: 'p',
      text: 'In LisaVault, each item is encrypted on your device as **one sealed block**: its name, username, website address, password, notes and authenticator key together. Our server stores that block and nothing readable beside it. From the server\'s side, a bank login and a streaming login look the same.',
    },
    { type: 'h2', text: 'What we can see' },
    {
      type: 'p',
      text: 'Every service that stores encrypted data still sees something. This is our list:',
    },
    {
      type: 'ul',
      items: [
        'Your email address',
        'How many items and folders you have',
        'What type each item is: login, card, note or identity',
        'When items were created and last changed',
        'When and from where you sign in',
      ],
    },
    { type: 'h2', text: 'What we cannot see' },
    {
      type: 'ul',
      items: [
        'Your master password, or anything derived from it that we could reverse',
        'Any password, card number or note',
        'What your items are called',
        'Which websites or services you have accounts with',
        'Your Recovery Kit code',
        'What you search for, because search runs on your device',
      ],
    },
    { type: 'h2', text: 'Questions to ask any password manager' },
    {
      type: 'ul',
      items: [
        '**Is the website address encrypted**, or only the password?',
        '**Is the item name encrypted?** "Salary account" says a lot on its own.',
        '**Where do website icons come from?** Whoever serves an icon learns which site it is for.',
        '**Does the company publish what it can see?** If it only lists what it cannot, ask why.',
      ],
    },
    {
      type: 'p',
      text: 'We hold ourselves to the same questions. On the third one, our answer is not perfect yet: the web vault shows website icons using Google\'s icon service, which receives the website\'s domain name (we send it no referrer, and a plain letter is shown if it does not load). The browser extension draws a letter and fetches nothing. A self-hosted icon service, so that no third party is involved, is on our list.',
    },
    {
      type: 'p',
      text: '**Update, 14 December 2026:** the web vault no longer uses Google\'s icon service. Every website is now shown as a coloured letter drawn on your device, the same as in the browser extension, so no icon request leaves your browser at all.',
    },
    { type: 'h2', text: 'What we have not done yet' },
    {
      type: 'p',
      text: 'LisaVault has **not had an independent security audit**, and our client code is **not yet open source**. We use standard, well-reviewed building blocks (Argon2id, AES-256-GCM, HKDF and the browser\'s own WebCrypto), but nobody outside our team has reviewed how we put them together. You should weigh that, and we would rather say it than have you find out.',
    },
    {
      type: 'p',
      text: '**Update, 14 December 2026:** the code that encrypts your vault is now open source, with a written specification, at github.com/lisavault/lisavault-crypto. The rest of the web app is not published yet, and there has still been no independent audit.',
    },
    {
      type: 'p',
      text: '**Update, 30 December 2026:** the web app, the browser extension and the Android app are now open source under GPL-3.0, at github.com/lisavault, and each is updated there with every release. The server is not open source, and there has still been no independent audit.',
    },
    {
      type: 'p',
      text: 'The full list, with the technical details, is on our [security page](/security). If a line on it ever stops being true, that page changes first.',
    },
  ],
}
