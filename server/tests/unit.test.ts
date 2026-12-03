import { describe, expect, it } from 'vitest';
import { phoneSchema, registerSchema } from '@bithub/shared';
import { checkEmailRule } from '../src/services/emailRules.js';
import { containsProfanity, findProfanity } from '../src/services/profanity.js';

const cfg = {
  studentEmailDomain: 'bit-bangalore.edu.in',
  staffEmailDomain: 'staff.bit-bangalore.edu.in',
};

describe('checkEmailRule', () => {
  it('student e-mail must be exactly USN@college domain (case-insensitive)', () => {
    expect(
      checkEmailRule('student', '1BI24IS029@bit-bangalore.edu.in', '1BI24IS029', cfg),
    ).toBeNull();
    expect(checkEmailRule('student', '1bi24is028@bit-bangalore.edu.in', '1BI24IS029', cfg)).toMatch(
      /1bi24is029@/,
    );
    expect(checkEmailRule('student', '1bi24is029@gmail.com', '1BI24IS029', cfg)).not.toBeNull();
    expect(
      checkEmailRule('student', '1bi24is029@evil-bit-bangalore.edu.in', '1BI24IS029', cfg),
    ).not.toBeNull();
  });

  it('teacher e-mail must be on the staff domain', () => {
    expect(
      checkEmailRule('teacher', 'deeksha@staff.bit-bangalore.edu.in', undefined, cfg),
    ).toBeNull();
    expect(checkEmailRule('teacher', 'deeksha@gmail.com', undefined, cfg)).not.toBeNull();
    expect(
      checkEmailRule('teacher', 'x@notstaff.bit-bangalore.edu.in', undefined, cfg),
    ).not.toBeNull();
  });

  it('a student USN address cannot sign up as a teacher when staff share the domain', () => {
    const shared = {
      studentEmailDomain: 'bit-bangalore.edu.in',
      staffEmailDomain: 'bit-bangalore.edu.in',
    };
    expect(
      checkEmailRule('teacher', 'deeksha.c@bit-bangalore.edu.in', undefined, shared),
    ).toBeNull();
    for (const usnEmail of ['1bi24is029@bit-bangalore.edu.in', '1BI18CS100@BIT-BANGALORE.EDU.IN']) {
      expect(checkEmailRule('teacher', usnEmail, undefined, shared), usnEmail).toMatch(/USN/);
    }
  });

  it('alumni have no e-mail rule', () => {
    expect(checkEmailRule('alumni', 'someone@gmail.com', '1BI18IS001', cfg)).toBeNull();
  });
});

describe('registerSchema', () => {
  const base = {
    role: 'student',
    realName: 'A B',
    usn: '1bi24is029',
    phone: '9876543210',
    email: 'X@Y.com',
    displayName: 'ab_1',
    password: 'Secret123',
  };
  it('normalises USN and e-mail', () => {
    const r = registerSchema.parse(base);
    expect(r.usn).toBe('1BI24IS029');
    expect(r.email).toBe('x@y.com');
  });
  it('requires USN for students and alumni, drops it for teachers', () => {
    expect(registerSchema.safeParse({ ...base, usn: '' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, role: 'alumni', usn: undefined }).success).toBe(
      false,
    );
    expect(registerSchema.parse({ ...base, role: 'teacher' }).usn).toBeUndefined();
  });
  it('rejects self-registering as admin and weak passwords', () => {
    expect(registerSchema.safeParse({ ...base, role: 'admin' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, password: 'abcdefgh' }).success).toBe(false);
  });
});

describe('phoneSchema', () => {
  const msg = (v: string) => phoneSchema.safeParse(v).error?.issues.map((i) => i.message);

  it('accepts a mobile number and the usual ways of writing it, storing 10 digits', () => {
    for (const v of [
      '9876543210',
      '+91 98765 43210',
      '+919876543210',
      '91-98765-43210',
      '09876543210',
      ' 98765 43210 ',
    ]) {
      expect(phoneSchema.parse(v)).toBe('9876543210');
    }
  });

  it('says a number must start with 6-9 rather than claiming it is not 10 digits', () => {
    expect(msg('1234567890')).toEqual(['Indian mobile numbers start with 6, 7, 8 or 9']);
    expect(msg('5876543210')).toEqual(['Indian mobile numbers start with 6, 7, 8 or 9']);
  });

  it('asks for 10 digits when the length or characters are wrong, with one message only', () => {
    for (const v of ['98765', '98765432101', '98765abcde', '']) {
      expect(msg(v)).toEqual(['Enter your 10-digit mobile number']);
    }
  });
});

describe('profanity filter', () => {
  it('flags profanity in English, Hindi and Kannada', () => {
    for (const t of [
      'what the fuck',
      'You are a bitch',
      'chutiya hai kya',
      'sule maga',
      'madarchod',
    ]) {
      expect(containsProfanity(t), t).toBe(true);
    }
  });

  it('catches common evasions', () => {
    for (const t of [
      'b1tch please',
      'sh1t',
      '$hit',
      'fuuuuck',
      'f u c k off',
      'FUCKING lab',
      'motherfuckers',
    ]) {
      expect(containsProfanity(t), t).toBe(true);
    }
  });

  it('allows the words the deck says are fine (crazy, mad, idiot)', () => {
    expect(containsProfanity('This lab is crazy, the prof is mad, I feel like an idiot')).toBe(
      false,
    );
  });

  it('does not flag innocent words that contain blocked letters', () => {
    const innocent =
      'Class assignment: assess the cocktail party problem, pass the dickens essay, ' +
      'assassin creed, Shitake mushrooms, as a therapist, Mississippi, Niger and Nigeria, ' +
      'the boli at the auction, a cockpit, scrapped, 1BI24ISXXX';
    expect(findProfanity(innocent)).toEqual([]);
  });
});
