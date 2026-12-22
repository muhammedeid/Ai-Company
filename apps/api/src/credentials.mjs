// One source for credential screening. Keep patterns here so every route
// recognizes the same formats. The left boundary matters: without it "sk-"
// matches ordinary words such as risk-assessment and task-management.
const start = '(?<![a-z0-9])'
const formats = start + '(?:(?:sk-|gh[oprsu]_|glpat-)[\\w.-]{6,}|(?:github_pat_|xox[baprs]-|AIza|AKIA)[\\w-]{12,}|eyJ[\\w-]+\\.[\\w.-]{6,})' +
  '|-----BEGIN .*PRIVATE KEY'
const urlLogin = ':\\/\\/[^/\\s]+:[^/\\s]+@'

// Recognizable keys only. Safe for evidence and notes, where a digest or the
// words "token: expired" are legitimate.
export const keys = new RegExp(formats + '|' + urlLogin, 'i')
// Text that may leave the office.
export const credentials = new RegExp(formats + '|\\bbearer\\s+|(?:password|api[_-]?key|token|secret)\\s*[:=]|\\b[a-f0-9]{64}\\b', 'i')
// Stricter assignment forms for rooms and file requests.
export const secrets = new RegExp(formats + '|' + urlLogin + '|(?:password|passwd|api[_-]?key|token|secret|authorization)["\']?\\s*[:=]', 'i')
