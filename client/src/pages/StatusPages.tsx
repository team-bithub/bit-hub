import { Link } from 'react-router';
import { Card } from '../components/ui/Card';

function StatusPage({ code, title, body }: { code: string; title: string; body: string }) {
  return (
    <Card className="mx-auto max-w-md p-8 text-center">
      <p className="text-sm font-semibold text-accent-700">{code}</p>
      <h1 className="mt-1 text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-ink-500">{body}</p>
      <Link to="/boards" className="mt-6 inline-block text-sm font-medium text-ink-900 underline">
        Back to the boards
      </Link>
    </Card>
  );
}

export const NotFoundPage = () => (
  <StatusPage code="404" title="Page not found" body="That page does not exist." />
);

export const ForbiddenPage = () => (
  <StatusPage code="403" title="Not allowed" body="Your role does not have access to this page." />
);
