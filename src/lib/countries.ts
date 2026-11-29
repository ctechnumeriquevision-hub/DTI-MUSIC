export interface CountryDialOption {
  code: string;
  name: string;
  flag: string;
  dialCode: string;
  placeholder: string;
}

export const COUNTRY_DIAL_OPTIONS: CountryDialOption[] = [
  { code: 'CI', name: 'Côte d’Ivoire', flag: '🇨🇮', dialCode: '+225', placeholder: '07 00 00 00 00' },
  { code: 'SN', name: 'Sénégal', flag: '🇸🇳', dialCode: '+221', placeholder: '77 000 00 00' },
  { code: 'CM', name: 'Cameroun', flag: '🇨🇲', dialCode: '+237', placeholder: '6 70 00 00 00' },
  { code: 'CD', name: 'RD Congo', flag: '🇨🇩', dialCode: '+243', placeholder: '81 000 00 00' },
  { code: 'CG', name: 'Congo', flag: '🇨🇬', dialCode: '+242', placeholder: '06 000 00 00' },
  { code: 'ML', name: 'Mali', flag: '🇲🇱', dialCode: '+223', placeholder: '70 00 00 00' },
  { code: 'BF', name: 'Burkina Faso', flag: '🇧🇫', dialCode: '+226', placeholder: '70 00 00 00' },
  { code: 'TG', name: 'Togo', flag: '🇹🇬', dialCode: '+228', placeholder: '90 00 00 00' },
  { code: 'BJ', name: 'Bénin', flag: '🇧🇯', dialCode: '+229', placeholder: '97 00 00 00' },
  { code: 'GN', name: 'Guinée', flag: '🇬🇳', dialCode: '+224', placeholder: '620 00 00 00' },
  { code: 'NE', name: 'Niger', flag: '🇳🇪', dialCode: '+227', placeholder: '90 00 00 00' },
  { code: 'GA', name: 'Gabon', flag: '🇬🇦', dialCode: '+241', placeholder: '07 00 00 00' },
  { code: 'TD', name: 'Tchad', flag: '🇹🇩', dialCode: '+235', placeholder: '66 00 00 00' },
  { code: 'CF', name: 'Centrafrique', flag: '🇨🇫', dialCode: '+236', placeholder: '70 00 00 00' },
  { code: 'MR', name: 'Mauritanie', flag: '🇲🇷', dialCode: '+222', placeholder: '22 00 00 00' },
  { code: 'MG', name: 'Madagascar', flag: '🇲🇬', dialCode: '+261', placeholder: '32 00 000 00' },
  { code: 'MA', name: 'Maroc', flag: '🇲🇦', dialCode: '+212', placeholder: '6 00 00 00 00' },
  { code: 'DZ', name: 'Algérie', flag: '🇩🇿', dialCode: '+213', placeholder: '5 50 00 00 00' },
  { code: 'TN', name: 'Tunisie', flag: '🇹🇳', dialCode: '+216', placeholder: '20 000 000' },
  { code: 'NG', name: 'Nigeria', flag: '🇳🇬', dialCode: '+234', placeholder: '803 000 0000' },
  { code: 'GH', name: 'Ghana', flag: '🇬🇭', dialCode: '+233', placeholder: '24 000 0000' },
  { code: 'KE', name: 'Kenya', flag: '🇰🇪', dialCode: '+254', placeholder: '712 000 000' },
  { code: 'ZA', name: 'Afrique du Sud', flag: '🇿🇦', dialCode: '+27', placeholder: '71 000 0000' },
  { code: 'FR', name: 'France', flag: '🇫🇷', dialCode: '+33', placeholder: '6 00 00 00 00' },
  { code: 'BE', name: 'Belgique', flag: '🇧🇪', dialCode: '+32', placeholder: '470 00 00 00' },
  { code: 'CH', name: 'Suisse', flag: '🇨🇭', dialCode: '+41', placeholder: '79 000 00 00' },
  { code: 'CA', name: 'Canada', flag: '🇨🇦', dialCode: '+1', placeholder: '514 000 0000' },
  { code: 'US', name: 'États-Unis', flag: '🇺🇸', dialCode: '+1', placeholder: '212 000 0000' },
  { code: 'GB', name: 'Royaume-Uni', flag: '🇬🇧', dialCode: '+44', placeholder: '7700 900000' },
  { code: 'ES', name: 'Espagne', flag: '🇪🇸', dialCode: '+34', placeholder: '600 00 00 00' },
  { code: 'IT', name: 'Italie', flag: '🇮🇹', dialCode: '+39', placeholder: '320 000 0000' },
  { code: 'DE', name: 'Allemagne', flag: '🇩🇪', dialCode: '+49', placeholder: '151 00000000' },
  { code: 'PT', name: 'Portugal', flag: '🇵🇹', dialCode: '+351', placeholder: '912 000 000' },
  { code: 'BR', name: 'Brésil', flag: '🇧🇷', dialCode: '+55', placeholder: '11 90000 0000' },
  { code: 'HT', name: 'Haïti', flag: '🇭🇹', dialCode: '+509', placeholder: '34 00 0000' },
];

export const PHONE_AUTH_DOMAIN = 'dominants.dtimusic.app';

export function getCountryByCode(code: string): CountryDialOption {
  return COUNTRY_DIAL_OPTIONS.find((c) => c.code === code) || COUNTRY_DIAL_OPTIONS[0];
}

export function normalizePhoneE164(dialCode: string, localNumber: string): string | null {
  const dialDigits = dialCode.replace(/\D/g, '');
  const rawDigits = localNumber.replace(/\D/g, '');
  if (!dialDigits || rawDigits.length < 6 || rawDigits.length > 15) return null;

  // Handle users who already pasted the full country dial code
  const combined =
    rawDigits.startsWith(dialDigits) && rawDigits.length >= dialDigits.length + 6
      ? rawDigits
      : `${dialDigits}${rawDigits}`;

  if (combined.length < 7 || combined.length > 16) return null;
  return `+${combined}`;
}

export function phoneToFirebaseAuthEmail(e164Phone: string): string {
  const digits = e164Phone.replace(/\D/g, '');
  return `tel.${digits}@${PHONE_AUTH_DOMAIN}`;
}

export function isPhoneAuthEmail(email?: string | null): boolean {
  if (!email) return false;
  return new RegExp(`^tel\\.[0-9]{6,16}@${PHONE_AUTH_DOMAIN.replace(/\./g, '\\.')}$`, 'i').test(email);
}

export function maskPhoneNumber(e164Phone: string): string {
  const clean = e164Phone.trim();
  if (clean.length <= 6) return clean;
  return `${clean.slice(0, 5)} •••• ${clean.slice(-3)}`;
}

export function evaluatePasswordStrength(pw: string): {
  valid: boolean;
  label: string;
  score: number;
} {
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Za-z]/.test(pw) && /\d/.test(pw)) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) score += 1;

  const valid = pw.length >= 8 && /[A-Za-z]/.test(pw) && /\d/.test(pw);
  const label =
    pw.length === 0
      ? 'Saisissez au moins 8 caractères (lettres + chiffres)'
      : !valid
        ? 'Minimum 8 caractères incluant lettres et chiffres'
        : score >= 4
          ? 'Très sécurisé'
          : score === 3
            ? 'Sécurisé'
            : 'Acceptable';

  return { valid, label, score };
}
