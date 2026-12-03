import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { api, ApiRequestError } from '../lib/api';
import { RegisterPage } from '../pages/RegisterPage';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn() } };
});
const post = vi.mocked(api.post);
/** The FormData sent to /auth/register (the free-name check is sent first). */
const sentForm = () => post.mock.calls.find(([url]) => url === '/auth/register')![1] as FormData;

const png = () =>
  new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'id.png', { type: 'image/png' });

function renderPage() {
  render(
    <MemoryRouter>
      <RegisterPage />
    </MemoryRouter>,
  );
  return userEvent.setup();
}

/** Picks a role, fills the details step with valid values, and moves to the ID card step. */
async function fillDetails(user: ReturnType<typeof userEvent.setup>, role = 'Student') {
  await user.click(screen.getByRole('radio', { name: new RegExp(role) }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.type(screen.getByLabelText(/Full name/), 'Atul Krishna');
  if (role !== 'Teacher') await user.type(screen.getByLabelText(/^USN/), '1bi24is029');
  if (role !== 'Student')
    await user.type(screen.getByLabelText(/e-mail/i), 'deeksha@bit-bangalore.edu.in');
  await user.type(screen.getByLabelText('Mobile number'), '9876543210');
  await user.type(screen.getByLabelText('Display name'), 'atul_k');
  await user.type(screen.getByLabelText('Password'), 'Secret123');
  await user.type(screen.getByLabelText('Confirm password'), 'Secret123');
  await user.click(screen.getByRole('button', { name: 'Continue' }));
}

describe('RegisterPage', () => {
  // vitest.config.ts restoreMocks resets `post` between tests; no manual reset needed.

  it('validates the details step with the shared schema before moving on', async () => {
    const user = renderPage();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.type(screen.getByLabelText(/^USN/), 'abc');
    await user.type(screen.getByLabelText('Mobile number'), '123');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(screen.getByText('USN must look like 1BI24ISXXX')).toBeInTheDocument();
    expect(screen.getByText('Enter your 10-digit mobile number')).toBeInTheDocument();
    expect(screen.queryByText('College ID card')).not.toBeInTheDocument();
  });

  it('asks for the password twice and makes the user retype it when they differ', async () => {
    const user = renderPage();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.type(screen.getByLabelText(/Full name/), 'Atul Krishna');
    await user.type(screen.getByLabelText(/^USN/), '1bi24is029');
    await user.type(screen.getByLabelText('Mobile number'), '9876543210');
    await user.type(screen.getByLabelText('Display name'), 'atul_k');
    await user.type(screen.getByLabelText('Password'), 'Secret123');

    // Not confirmed yet.
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Type your password again to confirm it')).toBeInTheDocument();

    // A typo: refused, and the confirm box is emptied for a fresh attempt.
    const confirm = screen.getByLabelText('Confirm password');
    await user.type(confirm, 'Secret124');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      screen.getByText("The passwords don't match. Type your password again."),
    ).toBeInTheDocument();
    expect(confirm).toHaveValue('');
    expect(confirm).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText('College ID card')).not.toBeInTheDocument();

    // Typed again correctly: on to the ID card.
    await user.type(confirm, 'Secret123');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('College ID card')).toBeInTheDocument();
  });

  it('reports a weak password before comparing the confirmation', async () => {
    const user = renderPage();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.type(screen.getByLabelText('Confirm password'), 'different');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.queryByText(/passwords don't match/)).toBeNull();
    expect(screen.getByLabelText('Confirm password')).toHaveValue('different');
  });

  it('explains that a mobile number must start with 6-9', async () => {
    const user = renderPage();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.type(screen.getByLabelText('Mobile number'), '1234567890');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Indian mobile numbers start with 6, 7, 8 or 9')).toBeInTheDocument();
  });

  it('fills a student e-mail in from the USN', async () => {
    const user = renderPage();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.type(screen.getByLabelText(/^USN/), '1BI24IS029');
    expect(screen.getByLabelText('College e-mail')).toHaveValue('1bi24is029@bit-bangalore.edu.in');
  });

  it('submits every field and the ID card as multipart form data', async () => {
    post.mockResolvedValue({ data: {} });
    const user = renderPage();
    await fillDetails(user);
    await user.upload(screen.getByLabelText(/Choose a photo/), png());
    await user.click(screen.getByRole('button', { name: 'Submit for review' }));

    expect(post).toHaveBeenCalledWith('/auth/register', expect.any(FormData));
    const form = sentForm();
    expect(Object.fromEntries([...form.entries()].filter(([k]) => k !== 'idCard'))).toEqual({
      role: 'student',
      realName: 'Atul Krishna',
      usn: '1bi24is029',
      phone: '9876543210',
      email: '1bi24is029@bit-bangalore.edu.in',
      displayName: 'atul_k',
      password: 'Secret123',
    });
    expect(form.get('idCard')).toBeInstanceOf(File);
    expect(await screen.findByText('Registration received')).toBeInTheDocument();
  });

  it('does not send a USN for teachers', async () => {
    post.mockResolvedValue({ data: {} });
    const user = renderPage();
    await fillDetails(user, 'Teacher');
    await user.upload(screen.getByLabelText(/Choose a photo/), png());
    await user.click(screen.getByRole('button', { name: 'Submit for review' }));
    const form = sentForm();
    expect(form.has('usn')).toBe(false);
    expect(form.get('email')).toBe('deeksha@bit-bangalore.edu.in');
  });

  it('says the account already exists as soon as Continue is pressed, before the ID card', async () => {
    post.mockImplementation(async (url: string) => {
      if (url !== '/auth/register/check') throw new Error('should not get this far');
      throw new ApiRequestError(409, 'CONFLICT', 'An account with this USN already exists.', {
        fields: ['USN', 'e-mail'],
        accountExists: true,
      });
    });
    const user = renderPage();
    await fillDetails(user);

    expect(post).toHaveBeenCalledWith('/auth/register/check', {
      email: '1bi24is029@bit-bangalore.edu.in',
      usn: '1bi24is029',
      displayName: 'atul_k',
    });
    expect(await screen.findByText('You already have an account')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in instead' })).toHaveAttribute('href', '/login');
    expect(screen.getByText('An account with this USN already exists')).toBeInTheDocument();
    expect(screen.getByLabelText(/^USN/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText('College ID card')).not.toBeInTheDocument();
  });

  it('asks only for another display name when just the name is taken', async () => {
    post.mockImplementation(async () => {
      throw new ApiRequestError(409, 'CONFLICT', 'That display name is taken. Choose another.', {
        fields: ['display name'],
        accountExists: false,
      });
    });
    const user = renderPage();
    await fillDetails(user);
    expect(
      await screen.findByText('This display name is taken. Choose another.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('You already have an account')).toBeNull();
  });

  it('still catches a duplicate at submit if it appeared after the check', async () => {
    post.mockImplementation(async (url: string) => {
      if (url === '/auth/register/check') return { data: undefined };
      throw new ApiRequestError(409, 'CONFLICT', 'An account with this USN already exists.', {
        fields: ['USN'],
        accountExists: true,
      });
    });
    const user = renderPage();
    await fillDetails(user);
    await user.upload(screen.getByLabelText(/Choose a photo/), png());
    await user.click(screen.getByRole('button', { name: 'Submit for review' }));
    expect(await screen.findByText('You already have an account')).toBeInTheDocument();
    expect(screen.getByLabelText(/^USN/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('goes on to the ID card if the check itself fails (the server checks again)', async () => {
    post.mockRejectedValue(new ApiRequestError(429, 'RATE_LIMITED', 'Too many attempts'));
    const user = renderPage();
    await fillDetails(user);
    expect(await screen.findByText('College ID card')).toBeInTheDocument();
  });

  it('keeps an AI-rejected ID card on the ID card step', async () => {
    post.mockImplementation(async () => {
      throw new ApiRequestError(
        400,
        'AI_GENERATED_ID',
        'Your ID card image looks AI-generated or edited.',
      );
    });
    const user = renderPage();
    await fillDetails(user);
    await user.upload(screen.getByLabelText(/Choose a photo/), png());
    await user.click(screen.getByRole('button', { name: 'Submit for review' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('looks AI-generated');
    expect(screen.getByRole('button', { name: 'Submit for review' })).toBeInTheDocument();
  });

  it('refuses files that are not images before uploading anything', async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );
    await fillDetails(user);
    await user.upload(
      screen.getByLabelText(/Choose a photo/),
      new File(['%PDF'], 'id.pdf', { type: 'application/pdf' }),
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Use a JPEG, PNG or WebP photo');
    expect(post).not.toHaveBeenCalledWith('/auth/register', expect.anything());
  });
});
