const assert = require('node:assert/strict');
const test = require('node:test');

test('grant and revoke use atomic permission operations', async () => {
  const operations = [];
  const model = {updateOne(...args) { operations.push(args); return {exec: async () => {}}; }};
  const mongoose = {models: {authz_user_permissions: model, authz_group_permissions: model}};
  const service = new (require('..'))({config: {get: () => ({storageService: 'mongoose'})}, mongoose: {mongoose}});
  const user = service.user('u');
  const permission = {resourceType: 'document', resourceId: '1', permissions: ['read']};
  await user.allow(permission).deny(permission).apply();
  await user.apply();
  assert.equal(operations.length, 2);
  assert.deepEqual(operations[0][1], {$addToSet: {permissions: {$each: ['read']}}});
  assert.deepEqual(operations[1][1], {$pullAll: {permissions: ['read']}});
});

test('default memory store keeps grants within the application and supports revocation', async () => {
  const Authorize = require('..');
  const services = {config: {get: () => undefined}};
  const first = new Authorize(services);
  const second = new Authorize(services);
  const permission = {resourceType: 'document', resourceId: '1', permissions: ['read']};
  await first.user('u').allow(permission).apply();
  assert.deepEqual((await first.user('u').getPermissions())[0].permissions, ['read']);
  assert.deepEqual(await second.user('u').getPermissions(), []);
  await first.user('u').deny(permission).apply();
  assert.deepEqual((await first.user('u').getPermissions())[0].permissions, []);
});
