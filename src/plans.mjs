// Billing adapters can map these stable IDs to provider price IDs later.
export const plans = [
  {
    id: 'core', name: 'Core', pricePence: 0, available: true,
    description: 'Self-hosted tools for your everyday development workflow.',
    features: ['Local reviews and security checks', 'Read-only GitHub pull requests', 'Node.js tests and uptime history', 'Local team roster and issue board'],
  },
  {
    id: 'pro', name: 'Pro', pricePence: 999, available: false,
    description: 'Planned hosted tools for developers who want managed checks.',
    features: ['Managed uptime checks', 'Scheduled repository reviews', 'Email notifications'],
  },
  {
    id: 'business', name: 'Business', pricePence: 2999, available: false,
    description: 'Planned shared workspaces for development teams.',
    features: ['Everything planned for Pro', 'Shared workspaces and role permissions', 'Audit history'],
  },
];

export function billingStatus() {
  return { activePlan: 'core', checkoutEnabled: false, currency: 'GBP', plans };
}
