import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { ApiRequestError, errorMessage } from '../lib/api';

/** What to show for a failed sign-in, by the server's error code. */
function loginProblem(err: unknown): { tone: 'error' | 'info'; title: string; body?: string } {
  if (err instanceof ApiRequestError) {
    if (err.code === 'ACCOUNT_PENDING') {
      return {
        tone: 'info',
        title: 'Your account is waiting for approval',
        body: 'An administrator checks every ID card before the account is activated. Try again later.',
      };
    }
    if (err.code === 'ACCOUNT_REJECTED') {
      const reason = (err.details as { reason?: string | null } | undefined)?.reason;
      return {
        tone: 'error',
        title: 'Your registration was not approved',
        body: reason
          ? `Reason: ${reason.replace(/\.$/, '')}. Fix this and sign up again; your earlier sign-up is replaced.`
          : 'Check your details and ID card photo, then sign up again; your earlier sign-up is replaced.',
      };
    }
    if (err.code === 'ACCOUNT_BANNED') {
      const reason = (err.details as { reason?: string | null } | undefined)?.reason;
      return {
        tone: 'error',
        title: 'This account has been banned',
        body: `${reason ? `Reason: ${reason.replace(/\.$/, '')}. ` : ''}Contact an administrator if you think this is a mistake.`,
      };
    }
  }
  return { tone: 'error', title: errorMessage(err) };
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/boards';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [problem, setProblem] = useState<ReturnType<typeof loginProblem> | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setProblem(null);
    try {
      await login({ email, password });
      navigate(from, { replace: true });
    } catch (err) {
      setProblem(loginProblem(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="p-6 sm:p-8">
      <h1 className="text-xl font-semibold tracking-tight">Sign in</h1>
      <p className="mt-1 text-sm text-ink-500">Use the e-mail you registered with.</p>

      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
        {problem && (
          <Alert tone={problem.tone} title={problem.title}>
            {problem.body}
          </Alert>
        )}
        <Input
          label="E-mail"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Input
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button
          type="submit"
          className="w-full"
          loading={submitting}
          disabled={!email || !password}
        >
          Sign in
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-ink-500">
        New to BIT HUB?{' '}
        <Link to="/register" className="font-medium text-ink-900 underline">
          Create an account
        </Link>
      </p>
    </Card>
  );
}
