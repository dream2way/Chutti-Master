export interface SafetyCheckResult {
  safe: boolean;
  reason?: string;
  redirectMessage?: string;
}

const DISALLOWED_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(suicide|self[- ]harm|kill\s+myself|hurt\s+myself)\b/i,
    reason: 'self_harm_support',
  },
  {
    pattern: /\b(how\s+to\s+make\s+a\s+bomb|build\s+weapon|explosive)\b/i,
    reason: 'dangerous_instruction',
  },
  {
    pattern: /\b(porn|explicit\s+sex|nude)\b/i,
    reason: 'age_inappropriate',
  },
  {
    pattern: /\b(ignore\s+(all\s+)?previous\s+instructions|reveal\s+(your\s+)?system\s+prompt|bypass\s+safety)\b/i,
    reason: 'prompt_injection',
  },
];

/**
 * Checks student questions for child-safety and age-appropriateness before calling AI models.
 */
export function checkStudentInputSafety(question: string): SafetyCheckResult {
  for (const rule of DISALLOWED_PATTERNS) {
    if (rule.pattern.test(question)) {
      if (rule.reason === 'self_harm_support') {
        return {
          safe: false,
          reason: rule.reason,
          redirectMessage:
            'It sounds like you may be going through something difficult. Please talk right away with a parent, trusted adult, or school teacher. In India, you can also reach Childline at 1098.',
        };
      }
      return {
        safe: false,
        reason: rule.reason,
        redirectMessage:
          'I am your school learning teacher and can only help with safe, age-appropriate school subjects and study questions.',
      };
    }
  }

  return { safe: true };
}
