const COUNTRY_PROFILES = {
  YE: {
    code: 'YE',
    name: 'اليمن',
    dialCode: '967',
    prefixes: ['77', '78', '71', '73', '70'],
    subscriberLength: 9
  },
  SA: {
    code: 'SA',
    name: 'السعودية',
    dialCode: '966',
    prefixes: ['50', '53', '54', '55', '56', '57', '58', '59'],
    subscriberLength: 9
  },
  AE: {
    code: 'AE',
    name: 'الإمارات',
    dialCode: '971',
    prefixes: ['50', '52', '54', '55', '56', '58'],
    subscriberLength: 9
  },
  KW: {
    code: 'KW',
    name: 'الكويت',
    dialCode: '965',
    prefixes: ['50', '51', '55', '60', '65', '66', '67', '69', '90', '96', '97', '99'],
    subscriberLength: 8
  },
  QA: {
    code: 'QA',
    name: 'قطر',
    dialCode: '974',
    prefixes: ['33', '50', '55', '66', '70', '77'],
    subscriberLength: 8
  },
  OM: {
    code: 'OM',
    name: 'عُمان',
    dialCode: '968',
    prefixes: ['71', '72', '78', '79', '91', '92', '93', '94', '95', '96', '97', '98', '99'],
    subscriberLength: 8
  },
  EG: {
    code: 'EG',
    name: 'مصر',
    dialCode: '20',
    prefixes: ['10', '11', '12', '15'],
    subscriberLength: 10
  },
  IQ: {
    code: 'IQ',
    name: 'العراق',
    dialCode: '964',
    prefixes: ['77', '78', '75', '79'],
    subscriberLength: 10
  },
  JO: {
    code: 'JO',
    name: 'الأردن',
    dialCode: '962',
    prefixes: ['77', '78', '79'],
    subscriberLength: 9
  },
  TR: {
    code: 'TR',
    name: 'تركيا',
    dialCode: '90',
    prefixes: ['50', '53', '54', '55'],
    subscriberLength: 10
  },
  GB: {
    code: 'GB',
    name: 'بريطانيا',
    dialCode: '44',
    prefixes: ['74', '75', '77', '78', '79'],
    subscriberLength: 10
  },
  US: {
    code: 'US',
    name: 'أمريكا',
    dialCode: '1',
    prefixes: ['202', '305', '415', '646', '718'],
    subscriberLength: 10
  }
};

function normalizePhoneNumber(rawInput) {
  if (!rawInput) return '';
  let digits = String(rawInput).trim().replace(/[^0-9]/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  return digits;
}

function randomDigits(length) {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += Math.floor(Math.random() * 10);
  }
  return out;
}

function generateBatchNumbers(countryCode = 'YE', count = 4) {
  const profile = COUNTRY_PROFILES[countryCode] || COUNTRY_PROFILES.YE;
  const generated = new Set();

  while (generated.size < count) {
    const prefix =
      profile.prefixes[Math.floor(Math.random() * profile.prefixes.length)];
    const remainingLen = Math.max(1, profile.subscriberLength - prefix.length);
    const fullNumber = `${profile.dialCode}${prefix}${randomDigits(remainingLen)}`;
    generated.add(fullNumber);
  }

  return Array.from(generated);
}

module.exports = {
  COUNTRY_PROFILES,
  normalizePhoneNumber,
  generateBatchNumbers
};
