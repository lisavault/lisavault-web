/** Expiry and view-limit choices for a Send — shared by the Send page and "Share as link". */
export const SEND_EXPIRY_OPTIONS = [
  { value: '1', label: '1 hour' },
  { value: '24', label: '1 day' },
  { value: '168', label: '7 days' },
  { value: '720', label: '30 days' },
]
export const SEND_VIEW_OPTIONS = [
  { value: 'none', label: 'No limit' },
  { value: '1', label: '1 view' },
  { value: '2', label: '2 views' },
  { value: '5', label: '5 views' },
  { value: '10', label: '10 views' },
]
export const SEND_DEFAULT_EXPIRY = '168'
