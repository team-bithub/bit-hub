import { Card } from '../components/ui/Card';

/**
 * Stand-in for a page that has not been built yet. Remove each use as the real page lands:
 * Part A owns login, register and the Users/Approvals/Restrictions tabs; Part B owns boards,
 * events and the Events/Sponsor tabs.
 */
export function Placeholder({ title, owner }: { title: string; owner: 'Part A' | 'Part B' }) {
  return (
    <Card className="p-8 text-center">
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-ink-500">Coming soon ({owner}).</p>
    </Card>
  );
}
