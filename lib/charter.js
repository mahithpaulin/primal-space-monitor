import crypto from 'node:crypto';

export const CHARTER_VERSION = '1.1.0';
export const CHARTER_UPDATED_AT = '2026-11-29T00:00:00.000Z';

export const CHARTER_SECTIONS = [
  {
    title: 'What PrimalSpace is',
    body:
      'PrimalSpace is a private digital platform that its members call a city. It is a shared computing network and a shared social space. It is not a government, not a legal person, and it creates no jurisdiction, territory or legal status anywhere in the world.',
  },
  {
    title: 'What you give',
    body:
      'Citizens may lend idle compute from their devices. Lending is always optional, can be paused at any moment, and stops the moment you switch compute off. The city never takes compute you have not explicitly offered.',
  },
  {
    title: 'What you get',
    body:
      'Citizens earn compute credits for verified work and a small presence credit for keeping the network alive. Credits are internal units. They are redeemable for city benefits such as profile highlights, badges and address plaques. They are not money, cannot be withdrawn, and carry no value outside PrimalSpace.',
  },
  {
    title: 'How credits are counted',
    body:
      'A credit is the product of compute used, memory used and time worked, divided by three. Because the three factors multiply, work only earns when all of them are present. Presence credit is separate and small; it pays for keeping the network online.',
  },
  {
    title: 'Addresses and identity',
    body:
      'Every enrolled device is issued one permanent address by the city. It is generated server-side, cannot be chosen or edited by the owner, and does not reveal an IP address or location. Your profile, name and picture belong to you and are separate from the address.',
  },
  {
    title: 'Districts and neighbours',
    body:
      'Citizens may found districts, post, comment and upvote inside them. The neighbourhood view ranks citizens by the connections they actually have inside the city, such as shared districts, group chats and work they ran for each other. Ranking is not a score, a rating or a popularity contest.',
  },
  {
    title: 'Withdrawing',
    body:
      'You can withdraw from citizenship at any time. Withdrawal keeps your address and your earned credit history, stops presence credit, and removes you from neighbourhood rankings and dispatch. Your address is never reassigned to another device.',
  },
  {
    title: 'Data and privacy',
    body:
      'The city records device identity, capabilities, work results, messages, group membership and credit movements in order to operate the network. It does not sell data, does not build advertising profiles, and does not share your details with third parties.',
  },
  {
    title: 'Leaving the city',
    body:
      'You can stop lending, withdraw from groups, redeem nothing further, or leave entirely at any time. Leaving stops all compute sharing, removes your device from dispatch and keeps the credit history that was already earned.',
  },
  {
    title: 'Limits',
    body:
      'The city is run by its operator, not by any authority. It may cap workloads, change credit rates, pause features or shut down. Nothing here is a contract with a government or a guarantee of service.',
  },
];

export function charterText(sections = CHARTER_SECTIONS) {
  return sections.map((section) => `${section.title}\n${section.body}`).join('\n\n');
}

export function charterHash(sections = CHARTER_SECTIONS) {
  return crypto.createHash('sha256').update(charterText(sections)).digest('hex');
}

export function charterView() {
  return {
    version: CHARTER_VERSION,
    hash: charterHash(),
    updated_at: CHARTER_UPDATED_AT,
    sections: CHARTER_SECTIONS,
  };
}
