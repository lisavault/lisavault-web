/**
 * English and Hindi text for the page where somebody OPENS a Send (/send/:id).
 *
 * That reader did not choose this product — a link arrived on WhatsApp — and is often the
 * least technical person in the conversation, so this is the first screen to speak Hindi.
 * Both languages are one typed table: a string added to English and not to Hindi fails
 * the build.
 *
 * The language choice is kept in this browser only (`lisavault.send.lang`).
 */

export type SendLang = 'en' | 'hi'

const KEY = 'lisavault.send.lang'

export function initialSendLang(): SendLang {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'en' || saved === 'hi') return saved
  } catch {
    // storage blocked — fall through to the browser's language
  }
  const preferred = typeof navigator !== 'undefined' ? navigator.language || '' : ''
  return preferred.toLowerCase().startsWith('hi') ? 'hi' : 'en'
}

export function saveSendLang(lang: SendLang): void {
  try {
    localStorage.setItem(KEY, lang)
  } catch {
    // not saved; the choice still applies to this visit
  }
}

const en = {
  locale: 'en-IN',
  title: 'Someone sent you a secure message',
  intro: (brand: string) =>
    `It was encrypted before it left their device. ${brand} can’t read it — only this link can open it.`,
  checking: 'Checking the link',
  cannotReach: (brand: string) => `Could not reach ${brand}. Check your connection and reload.`,
  badLinkTitle: 'This link is incomplete',
  badLinkBody:
    'The part after the # is the key, and it’s missing or damaged. Ask the sender to copy the whole link again.',
  goneTitle: 'This message is no longer available',
  goneBody: 'It has expired, reached its view limit, or was deleted by the sender. Ask them to send a new one.',
  errorTitle: 'Couldn’t open this message',
  decryptFailed:
    'This link could not decrypt the message. It may have been copied incompletely — ask the sender to send it again.',
  openFailed: 'Something went wrong opening this message. Please try again.',
  availableUntil: (when: string) => `Available until ${when}`,
  lastView: 'This is the last view — it will be deleted once you open it. Copy what you need.',
  viewsLeft: (n: number) => `${n} view${n === 1 ? '' : 's'} left`,
  passwordLabel: 'Password',
  passwordHint: 'The sender should have given you this separately.',
  passwordNeeded: 'Enter the password the sender gave you.',
  wrongPassword: 'Wrong password.',
  reveal: 'Reveal message',
  copy: 'Copy',
  copied: 'Copied',
  copyFailed: 'Could not copy',
  copyFailedHint: 'Select the text and copy it manually.',
  wasLastView: 'That was the last view — this message has now been deleted.',
  footer: (brand: string) =>
    `Sent securely with ${brand} — the password manager that can’t read your passwords. Free, with a built-in authenticator and breach alerts.`,
  sendYourOwn: 'Send your own secret →',
  createAccount: 'Create your free account →',
  reportLink: 'Report this message',
  reportThanks: 'Thank you. Your report has reached our team.',
  reportQuestion: 'What is wrong with this message?',
  reasons: {
    scam: 'It is a scam or is trying to cheat me',
    harassment: 'It is a threat or harassment',
    illegal: 'It is illegal',
    other: 'Something else',
  },
  reportNotePlaceholder: 'Anything else we should know? (optional)',
  reportNoteLabel: 'More details',
  reportPrivacy: 'We can’t read this message, and it is not sent with your report. Don’t paste passwords here.',
  reportFailed: 'Could not send the report. Try again.',
  reportSend: 'Send report',
  cancel: 'Cancel',
}

export type SendText = typeof en

const hi: SendText = {
  locale: 'hi-IN',
  title: 'किसी ने आपको एक सुरक्षित संदेश भेजा है',
  intro: (brand: string) =>
    `यह संदेश भेजने वाले के फ़ोन पर ही लॉक हो गया था। ${brand} इसे नहीं पढ़ सकता — सिर्फ़ यही लिंक इसे खोल सकता है।`,
  checking: 'लिंक जाँच रहे हैं',
  cannotReach: (brand: string) => `${brand} से संपर्क नहीं हो पाया। अपना इंटरनेट जाँचें और पेज दोबारा खोलें।`,
  badLinkTitle: 'यह लिंक अधूरा है',
  badLinkBody: 'लिंक में # के बाद का हिस्सा चाबी है, और वह गायब या ख़राब है। भेजने वाले से पूरा लिंक दोबारा कॉपी करके भेजने को कहें।',
  goneTitle: 'यह संदेश अब उपलब्ध नहीं है',
  goneBody: 'इसका समय पूरा हो गया, इसे जितनी बार खोला जा सकता था उतनी बार खोला जा चुका है, या भेजने वाले ने इसे मिटा दिया। उनसे नया लिंक भेजने को कहें।',
  errorTitle: 'यह संदेश नहीं खुल पाया',
  decryptFailed: 'इस लिंक से संदेश नहीं खुल सका। शायद लिंक पूरा कॉपी नहीं हुआ — भेजने वाले से दोबारा भेजने को कहें।',
  openFailed: 'संदेश खोलने में कुछ गड़बड़ हुई। कृपया दोबारा कोशिश करें।',
  availableUntil: (when: string) => `${when} तक उपलब्ध`,
  lastView: 'यह आख़िरी बार खुलेगा — खोलते ही मिट जाएगा। जो चाहिए उसे कॉपी कर लें।',
  viewsLeft: (n: number) => `${n} बार और खोला जा सकता है`,
  passwordLabel: 'पासवर्ड',
  passwordHint: 'भेजने वाले ने यह आपको अलग से बताया होगा।',
  passwordNeeded: 'भेजने वाले का दिया हुआ पासवर्ड डालें।',
  wrongPassword: 'पासवर्ड ग़लत है।',
  reveal: 'संदेश दिखाएँ',
  copy: 'कॉपी करें',
  copied: 'कॉपी हो गया',
  copyFailed: 'कॉपी नहीं हो पाया',
  copyFailedHint: 'टेक्स्ट चुनकर ख़ुद कॉपी करें।',
  wasLastView: 'यह आख़िरी बार था — यह संदेश अब मिटा दिया गया है।',
  footer: (brand: string) =>
    `${brand} से सुरक्षित भेजा गया — ऐसा पासवर्ड मैनेजर जो आपके पासवर्ड ख़ुद नहीं पढ़ सकता। मुफ़्त, OTP कोड और पासवर्ड लीक की जाँच के साथ।`,
  sendYourOwn: 'आप भी सुरक्षित लिंक भेजें →',
  createAccount: 'अपना मुफ़्त खाता बनाएँ →',
  reportLink: 'इस संदेश की शिकायत करें',
  reportThanks: 'धन्यवाद। आपकी शिकायत हमारी टीम तक पहुँच गई है।',
  reportQuestion: 'इस संदेश में क्या ग़लत है?',
  reasons: {
    scam: 'यह धोखाधड़ी है या मुझे ठगने की कोशिश है',
    harassment: 'यह धमकी या उत्पीड़न है',
    illegal: 'यह ग़ैर-क़ानूनी है',
    other: 'कुछ और',
  },
  reportNotePlaceholder: 'कुछ और बताना चाहें? (ज़रूरी नहीं)',
  reportNoteLabel: 'और जानकारी',
  reportPrivacy: 'हम यह संदेश नहीं पढ़ सकते, और यह आपकी शिकायत के साथ नहीं भेजा जाता। यहाँ पासवर्ड न लिखें।',
  reportFailed: 'शिकायत नहीं भेजी जा सकी। दोबारा कोशिश करें।',
  reportSend: 'शिकायत भेजें',
  cancel: 'रद्द करें',
}

export const SEND_TEXT: Record<SendLang, SendText> = { en, hi }
