import { USN_REGEX, type SelfRegisterRole } from '@bithub/shared';

export interface EmailRuleConfig {
  studentEmailDomain: string;
  staffEmailDomain: string;
}

/**
 * Per-role sign-up e-mail rule (PLAN.md, requirement 1).
 * Returns an error message, or null if the e-mail is acceptable.
 * - student: must be exactly <USN>@<student domain>
 * - teacher: must be on the staff domain, and not a student's USN address
 * - alumni:  no e-mail rule; the account always goes to manual review
 */
export function checkEmailRule(
  role: SelfRegisterRole,
  email: string,
  usn: string | undefined,
  cfg: EmailRuleConfig,
): string | null {
  const normalized = email.trim().toLowerCase();
  switch (role) {
    case 'student': {
      if (!usn) return 'USN is required for students';
      const expected = `${usn.toLowerCase()}@${cfg.studentEmailDomain}`;
      return normalized === expected
        ? null
        : `Students must sign up with their college e-mail: ${expected}`;
    }
    case 'teacher': {
      if (!normalized.endsWith(`@${cfg.staffEmailDomain}`)) {
        return `Teachers must sign up with a staff e-mail ending in @${cfg.staffEmailDomain}`;
      }
      // Staff and students may share a domain (BIT does), so a student's USN address
      // must not pass as a staff address.
      const local = normalized.slice(0, normalized.lastIndexOf('@')).toUpperCase();
      return USN_REGEX.test(local)
        ? 'Teachers must use their staff e-mail, not a student USN address'
        : null;
    }
    case 'alumni':
      return null;
  }
}
