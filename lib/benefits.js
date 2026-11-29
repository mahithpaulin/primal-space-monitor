export const BENEFITS = [
  {
    id: 'badge_founder',
    label: 'Founder badge',
    kind: 'badge',
    cost: 2,
    description: 'A founding citizen badge on your profile and in the neighbourhood.',
  },
  {
    id: 'badge_builder',
    label: 'Builder badge',
    kind: 'badge',
    cost: 5,
    description: 'Marks you as a citizen who ships work into the city.',
  },
  {
    id: 'plaque_lime',
    label: 'Lime address plaque',
    kind: 'plaque',
    cost: 1.5,
    description: 'Your address renders with the lime civic accent.',
  },
  {
    id: 'plaque_teal',
    label: 'Teal address plaque',
    kind: 'plaque',
    cost: 1.5,
    description: 'Your address renders with the teal civic accent.',
  },
  {
    id: 'profile_highlight',
    label: 'Profile highlight',
    kind: 'profile',
    cost: 3,
    description: 'Your profile appears first in neighbourhood listings.',
  },
  {
    id: 'district_charter',
    label: 'District founder title',
    kind: 'district',
    cost: 8,
    description: 'You can found new districts and name them.',
  },
];

const REQUIRED_BALANCE = 0.001;

export function benefitCatalog() {
  return BENEFITS.map((benefit) => ({ ...benefit }));
}

export function findBenefit(id) {
  return BENEFITS.find((benefit) => benefit.id === id) || null;
}

export function redeemedBenefits(device) {
  const list = Array.isArray(device?.benefits) ? device.benefits : [];
  return list.map((entry) => ({
    id: entry.id,
    label: entry.label ?? findBenefit(entry.id)?.label ?? entry.id,
    kind: entry.kind ?? null,
    redeemed_at: entry.redeemed_at ?? null,
  }));
}

export function hasBenefit(device, id) {
  return redeemedBenefits(device).some((entry) => entry.id === id);
}

export function redeemBenefit(state, device, benefitId, now = Date.now()) {
  const benefit = findBenefit(benefitId);
  if (!benefit) {
    const error = new Error('benefit_not_found');
    error.status = 404;
    throw error;
  }
  if (hasBenefit(device, benefit.id)) {
    const error = new Error('benefit_already_redeemed');
    error.status = 409;
    throw error;
  }
  const balance = Number(device.credits?.balance ?? 0);
  if (balance < benefit.cost + REQUIRED_BALANCE) {
    const error = new Error('insufficient_balance');
    error.status = 400;
    throw error;
  }
  const record = {
    id: benefit.id,
    label: benefit.label,
    kind: benefit.kind,
    cost: benefit.cost,
    redeemed_at: new Date(now).toISOString(),
  };
  device.benefits = [...redeemedBenefits(device), record];
  device.credits = {
    ...(device.credits || {}),
    balance: Math.round((balance - benefit.cost) * 1000) / 1000,
    spent_total: Math.round((Number(device.credits?.spent_total ?? 0) + benefit.cost) * 1000) / 1000,
  };
  device.wallet = {
    ...(device.wallet || {}),
    balance: device.credits.balance,
    spent_total: device.credits.spent_total,
  };
  return record;
}
