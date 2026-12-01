import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DynamoDBClient, GetItemCommand, QueryCommand } from '@aws-sdk/client-dynamodb'
import { loadPersonFields } from '../amplify/functions/imc-submit/person-profile'

test('customer email comes from the verified canonical person without exposing it in public fields', async () => {
  const original = DynamoDBClient.prototype.send
  const env = ['FITPESO_PESSOA_TABLE', 'FITPESO_PESSOA_IDENTIFICACAO_TABLE']
  const old = env.map(key => process.env[key])
  for (const key of env) process.env[key] = key
  let owner = 'person-1'
  let contact = 'cliente@example.com'
  const fallback = { name: 'Cliente Teste', dateOfBirth: '', googlePhotoUrl: '' }
  DynamoDBClient.prototype.send = (async (command: unknown) => {
    if (command instanceof GetItemCommand) {
      if (command.input.TableName === 'FITPESO_PESSOA_TABLE')
        return { Item: { nome: { S: 'Cliente Teste' }, contato_email: { S: contact } } }
      return { Item: { pessoa_id: { S: owner } } }
    }
    if (command instanceof QueryCommand) return { Items: [{ identificationKey: { S: 'EMAIL#cliente@example.com' } }] }
    throw new Error('Unexpected command')
  }) as typeof original
  try {
    assert.equal((await loadPersonFields('person-1', { ...fallback, email: '' })).email, 'cliente@example.com')
    assert.equal((await loadPersonFields('person-1', fallback)).email, undefined)
    owner = 'another-person'
    assert.equal((await loadPersonFields('person-1', { ...fallback, email: 'legado@example.com' })).email, 'legado@example.com')
    assert.equal((await loadPersonFields('person-1', { ...fallback, email: '' })).email, '')
    owner = 'person-1'
    contact = ''
    assert.equal((await loadPersonFields('person-1', { ...fallback, email: '' })).email, 'cliente@example.com')
  } finally {
    DynamoDBClient.prototype.send = original
    env.forEach((key, index) => { if (old[index] === undefined) delete process.env[key]; else process.env[key] = old[index] })
  }
})
