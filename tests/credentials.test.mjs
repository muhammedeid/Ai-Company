import test from 'node:test'
import assert from 'node:assert/strict'
import { credentials, keys, secrets } from '../apps/api/src/credentials.mjs'

const fill = 'A1b2'.repeat(9)
test('every screen recognizes the same synthetic key formats', () => {
  for (const prefix of ['ghp_','gho_','ghs_','github_pat_','glpat-','sk-','xoxb-','AIza','AKIA']) {
    for (const screen of [credentials, keys, secrets]) {
      for (const text of [prefix+fill, 'use '+prefix+fill, '('+prefix+fill+')', 'key='+prefix+fill]) assert.match(text, screen)
    }
  }
  assert.match('https://user:pass@example.org', keys)
  assert.match('-----BEGIN RSA PRIVATE KEY-----', keys)
})

test('ordinary project wording is accepted', () => {
  for (const text of ['Prepare a risk-assessment and task-management flow', 'disk-encryption-plan',
    'Add token refresh and password reset screens']) {
    for (const screen of [credentials, keys, secrets]) assert.doesNotMatch(text, screen)
  }
})

test('notes may cite a digest or a field name', () => {
  assert.doesNotMatch('sha256 ' + 'a'.repeat(64), keys)
  assert.doesNotMatch('Checked token: expired', keys)
  assert.match('token: value', credentials)
})
