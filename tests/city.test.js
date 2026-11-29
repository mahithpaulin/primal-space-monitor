import assert from 'node:assert/strict';
import test from 'node:test';

import { benefitCatalog, redeemBenefit, redeemedBenefits } from '../lib/benefits.js';
import {
  addComment,
  createDistrict,
  createPost,
  joinDistrict,
  leaveDistrict,
  postsOfDistrict,
  toggleUpvote,
} from '../lib/districts.js';
import { neighbourhood } from '../lib/graph.js';

function stateWithCitizens() {
  return {
    devices: {
      a: {
        id: 'a',
        name: 'Alpha',
        profile: { name: 'Alpha' },
        citizenship: { state: 'certified', address: 'PS-NORTH-AAAA-111' },
        credits: { balance: 10 },
      },
      b: {
        id: 'b',
        name: 'Beta',
        profile: { name: 'Beta' },
        citizenship: { state: 'certified', address: 'PS-HILL-BBBB-222' },
        credits: { balance: 0 },
      },
    },
    groups: {},
    messages: {},
    districts: {},
    posts: {},
    tasks: {},
  };
}

test('benefit catalog lists city perks with prices', () => {
  const catalog = benefitCatalog();
  assert.ok(catalog.length >= 4);
  assert.ok(catalog.every((benefit) => benefit.cost > 0 && benefit.label));
});

test('redeeming a perk debits the balance once', () => {
  const state = stateWithCitizens();
  const record = redeemBenefit(state, state.devices.a, 'badge_founder');
  assert.equal(record.id, 'badge_founder');
  assert.equal(state.devices.a.credits.balance, 8);
  assert.equal(state.devices.a.credits.spent_total, 2);
  assert.equal(redeemedBenefits(state.devices.a).length, 1);
  assert.throws(() => redeemBenefit(state, state.devices.a, 'badge_founder'), /benefit_already_redeemed/);
});

test('redeeming without enough credits fails', () => {
  const state = stateWithCitizens();
  assert.throws(() => redeemBenefit(state, state.devices.b, 'badge_founder'), /insufficient_balance/);
});

test('unknown perks are rejected', () => {
  const state = stateWithCitizens();
  assert.throws(() => redeemBenefit(state, state.devices.a, 'nope'), /benefit_not_found/);
});

test('districts track members and can be joined and left', () => {
  const state = stateWithCitizens();
  const district = createDistrict(state, 'a', { name: 'Builders', description: 'ship things', kind: 'guild' });
  assert.equal(district.members.length, 1);
  assert.equal(district.founder_address, 'PS-NORTH-AAAA-111');
  joinDistrict(state, district.id, 'b');
  assert.equal(state.districts[district.id].members.length, 2);
  leaveDistrict(state, district.id, 'b');
  assert.equal(state.districts[district.id].members.length, 1);
  assert.throws(() => createDistrict(state, 'a', { name: 'builders' }), /district_exists/);
});

test('posts need membership and support upvotes and comments', () => {
  const state = stateWithCitizens();
  const district = createDistrict(state, 'a', { name: 'Builders' });
  assert.throws(() => createPost(state, 'b', { districtId: district.id, title: 'hi' }), /join_district_first/);
  const post = createPost(state, 'a', { districtId: district.id, title: 'Release notes', body: 'shipped' });
  assert.equal(post.title, 'Release notes');
  const upvoted = toggleUpvote(state, post.id, 'b');
  assert.equal(upvoted.upvotes, 1);
  const unvoted = toggleUpvote(state, post.id, 'b');
  assert.equal(unvoted.upvotes, 0);
  const commented = addComment(state, post.id, 'b', 'nice work');
  assert.equal(commented.comments.length, 1);
});

test('posts rank by upvotes', () => {
  const state = stateWithCitizens();
  const district = createDistrict(state, 'a', { name: 'Builders' });
  joinDistrict(state, district.id, 'b');
  const first = createPost(state, 'a', { districtId: district.id, title: 'first' });
  createPost(state, 'b', { districtId: district.id, title: 'second' });
  toggleUpvote(state, first.id, 'b');
  const ranked = postsOfDistrict(state, district.id, 'b');
  assert.equal(ranked[0].id, first.id);
  assert.equal(ranked[0].upvoted, true);
});

test('neighbourhood ranks citizens by connection weight', () => {
  const state = stateWithCitizens();
  const district = createDistrict(state, 'a', { name: 'Builders' });
  joinDistrict(state, district.id, 'b');
  const view = neighbourhood(state, { viewerDeviceId: 'a' });
  assert.equal(view.citizens.length, 2);
  assert.ok(view.citizens[0].connection_weight > 0);
  assert.equal(view.citizens[0].connection_weight, view.citizens[1].connection_weight);
  assert.equal(view.viewer.address, 'PS-NORTH-AAAA-111');
  const alpha = view.citizens.find((citizen) => citizen.device_id === 'a');
  assert.equal(alpha.districts[0].name, 'Builders');
  assert.equal(alpha.connections, 1);
});
