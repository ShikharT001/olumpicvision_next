export const MARATHON_EVENT = {
  slug: 'saphale-lions-hill-marathon-2026',
  title: 'Saphale Lions Hill Marathon 2026',
  subtitle: 'First Hill Marathon in Palghar District',
  theme: 'Addiction-Free Youth – Water-Rich Village – Organ Donation Awareness',
  organizer: 'Lions Club of Saphale',
  district: 'Lions International • District 3231-A3 | Region 6 | Zone 11',
  managedBy: 'Olympic Vision Sports & Event Management',
  dateLabel: 'Sunday, 27 December 2026',
  raceDateIso: '2026-12-27',
  registrationEnabled: false,
  registrationClosesAt: '2026-12-25T00:00:00+05:30',
  registrationClosedTitle: 'Applications Closed — No Applications Accepted From Now',
  registrationClosedMessage:
    'Applications for the Saphale Lions Hill Marathon 2026 are closed. We are no longer accepting applications from now (25 December 2026 onwards). Thank you for your interest.',
  timeLabel: 'Morning 6:30 AM',
  venue: 'Rajguru H. M. Pandit Vidyalaya, Saphale (Ghat)',
  route: 'Rajguru Vidyalaya → Tandulwadi Ghat → Rajguru Vidyalaya',
  bannerImage: '/images/Marathon/Banner.jpeg',
  logos: {
    lionsInternational: '/images/Marathon/lion_international.jpeg',
    lionsClubSaphale: '/images/Marathon/lions_club.jpeg',
    collab: '/images/Marathon/collab.jpeg',
    olympicVision: '/images/brands/olympicvision.png',
    pdaa: '/images/Marathon/pdaa_logo.webp',
    palgharPolice: '/images/brands/Palghar_Police.webp',
    organAware: '/images/Marathon/o.jpeg',
  },
};

export function isMarathonRegistrationOpen(now = new Date()) {
  if (!MARATHON_EVENT.registrationEnabled) {
    return false;
  }
  return now.getTime() < Date.parse(MARATHON_EVENT.registrationClosesAt);
}

export const MARATHON_PARTNERS = [
  {
    src: MARATHON_EVENT.logos.lionsInternational,
    alt: 'Lions International Emblem',
    role: 'Supported By',
    name: 'Lions International',
  },
  {
    src: MARATHON_EVENT.logos.lionsClubSaphale,
    alt: 'Lions Club of Saphale Logo',
    role: 'Organized By',
    name: 'Lions Club of Saphale',
  },
  {
    src: MARATHON_EVENT.logos.collab,
    alt: 'Connect Collaborate Celebrate 2026-2027',
    role: 'Supported By',
    name: 'Connect • Collaborate • Celebrate',
  },
  {
    src: MARATHON_EVENT.logos.olympicVision,
    alt: 'Olympic Vision Sports & Event Management',
    role: 'Managed By',
    name: 'Olympic Vision India',
  },
  {
    src: MARATHON_EVENT.logos.pdaa,
    alt: 'Palghar District Athletics Association Logo',
    role: 'Supported By',
    name: 'Palghar District Athletics Association',
  },
  {
    src: MARATHON_EVENT.logos.palgharPolice,
    alt: 'Palghar Police Logo',
    role: 'Supported By',
    name: 'Palghar Police',
  },
  {
    src: MARATHON_EVENT.logos.organAware,
    alt: 'OrganAware10M.org by Rajesh Agarwal Logo',
    role: 'Supported By',
    name: 'OrganAware10M.org',
  },
];

export const RACE_CATEGORIES = [
  {
    value: '3km',
    label: '3 KM Hill Run',
    distanceKm: 3,
    badgeColor: '#db2777',
    description: 'Great for youth, students, families & first-time hill runners',
    feeRupees: 0,
  },
  {
    value: '4km',
    label: '4 KM Hill Run',
    distanceKm: 4,
    badgeColor: '#15803d',
    description: 'Community fitness hill run through scenic Saphale Ghat',
    feeRupees: 0,
  },
  {
    value: '5km',
    label: '5 KM Hill Run',
    distanceKm: 5,
    badgeColor: '#ea580c',
    description: 'Classic endurance run up to Tandulwadi Ghat stretch',
    feeRupees: 0,
  },
  {
    value: '6km',
    label: '6 KM Hill Run',
    distanceKm: 6,
    badgeColor: '#7e22ce',
    description: 'Intermediate hill challenge testing stamina & pace',
    feeRupees: 0,
  },
  {
    value: '8km',
    label: '8 KM Hill Run',
    distanceKm: 8,
    badgeColor: '#0284c7',
    description: 'Premier Saphale Lions Hill Marathon endurance track',
    feeRupees: 0,
  },
];

export const TSHIRT_SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
export const ALLOWED_GENDERS = ['male', 'female', 'other'];

export const RACE_DISTANCE_RULES = [
  { key: 'u14', label: 'U14 Boys/Girls – 3 KM', distanceCode: '3km', badgeColor: '#db2777' },
  { key: 'u17', label: 'U17 Boys/Girls – 4 KM', distanceCode: '4km', badgeColor: '#15803d' },
  { key: 'u19', label: 'U19 Boys/Girls – 5 KM', distanceCode: '5km', badgeColor: '#ea580c' },
  { key: 'open-women', label: 'Open Womens – 6 KM', distanceCode: '6km', badgeColor: '#7e22ce' },
  { key: 'open-men', label: 'Open Mens – 8 KM', distanceCode: '8km', badgeColor: '#0284c7' },
];

export const AGE_CATEGORIES = [
  {
    value: 'u14',
    shortLabel: 'U14',
    ageRangeLabel: 'DOB ≥ 01/01/2013',
    minDob: '2013-01-01',
    maxDobBefore: null,
    badgeColor: '#db2777',
    description: 'Under 14 Category (Born on or after 01/01/2013) • 3 KM',
  },
  {
    value: 'u17',
    shortLabel: 'U17',
    ageRangeLabel: '01/01/2010 – 31/12/2012',
    minDob: '2010-01-01',
    maxDobBefore: '2013-01-01',
    badgeColor: '#15803d',
    description: 'Under 17 Category (Born 01/01/2010 to 31/12/2012) • 4 KM',
  },
  {
    value: 'u19',
    shortLabel: 'U19',
    ageRangeLabel: '01/01/2008 – 31/12/2009',
    minDob: '2008-01-01',
    maxDobBefore: '2010-01-01',
    badgeColor: '#ea580c',
    description: 'Under 19 Category (Born 01/01/2008 to 31/12/2009) • 5 KM',
  },
  {
    value: 'open',
    shortLabel: 'Open',
    ageRangeLabel: 'DOB < 01/01/2008',
    minDob: null,
    maxDobBefore: '2008-01-01',
    badgeColor: '#7e22ce',
    description: 'Open Category (Born before 01/01/2008) • Womens 6 KM / Mens 8 KM',
  },
];

function parseDateOnly(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]) - 1;
      const day = Number(match[3]);
      const parsed = new Date(year, month, day);
      if (
        parsed.getFullYear() === year &&
        parsed.getMonth() === month &&
        parsed.getDate() === day
      ) {
        return parsed;
      }
      return null;
    }
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function calculateAge(dob, referenceDate = MARATHON_EVENT.raceDateIso) {
  const birthDate = parseDateOnly(dob);
  const refDate = parseDateOnly(referenceDate);

  if (!birthDate || !refDate) {
    return null;
  }

  let age = refDate.getFullYear() - birthDate.getFullYear();
  const monthDiff = refDate.getMonth() - birthDate.getMonth();

  if (
    monthDiff < 0 ||
    (monthDiff === 0 && refDate.getDate() < birthDate.getDate())
  ) {
    age -= 1;
  }

  return age;
}

export function getAgeCategoryByCode(code) {
  return AGE_CATEGORIES.find((cat) => cat.value === code) || null;
}

export function getAgeCategoryDisplayLabel(ageCategoryOrCode, gender = '') {
  const ageCat =
    typeof ageCategoryOrCode === 'string'
      ? getAgeCategoryByCode(ageCategoryOrCode)
      : ageCategoryOrCode;

  if (!ageCat) return '';

  const isYouth = ageCat.value === 'u14' || ageCat.value === 'u17' || ageCat.value === 'u19';
  let prefix = ageCat.shortLabel;

  if (gender === 'male') {
    prefix = isYouth ? `${ageCat.shortLabel} Boys` : 'Open Mens';
  } else if (gender === 'female') {
    prefix = isYouth ? `${ageCat.shortLabel} Girls` : 'Open Womens';
  }

  return `${prefix} (${ageCat.ageRangeLabel})`;
}

export function getAvailableAgeCategories({ dob, gender = '' } = {}) {
  if (!dob) return [];

  const birthDate = parseDateOnly(dob);
  const age = calculateAge(dob);
  if (!birthDate || age === null || age < 5 || age > 100) {
    return [];
  }

  const matched = AGE_CATEGORIES.find((cat) => {
    const minOk = !cat.minDob || birthDate >= parseDateOnly(cat.minDob);
    const maxOk = !cat.maxDobBefore || birthDate < parseDateOnly(cat.maxDobBefore);
    return minOk && maxOk;
  });

  if (!matched) return [];

  return [
    {
      ...matched,
      label: getAgeCategoryDisplayLabel(matched, gender),
    },
  ];
}

export function getAutoAssignedAgeCategory({ dob, gender = '' } = {}) {
  return getAvailableAgeCategories({ dob, gender })[0] || null;
}

export function getAutoAssignedRaceCategory({ dob, gender = '' } = {}) {
  const ageCat = getAutoAssignedAgeCategory({ dob, gender });
  if (!ageCat) return null;

  if (ageCat.value === 'u14') return getCategoryByCode('3km');
  if (ageCat.value === 'u17') return getCategoryByCode('4km');
  if (ageCat.value === 'u19') return getCategoryByCode('5km');

  // Adult categories (Open, Veterans, Seniors): Women -> 6 KM, Men -> 8 KM
  if (gender === 'female') return getCategoryByCode('6km');
  if (gender === 'male') return getCategoryByCode('8km');
  if (gender === 'other') return getCategoryByCode('6km');

  return null;
}

export function getAvailableRaceCategories() {
  return RACE_CATEGORIES;
}

export function getCategoryByCode(code) {
  return RACE_CATEGORIES.find((cat) => cat.value === code) || null;
}

export function getCategoryFeePaise() {
  return 0;
}

export function isAllowedAgeCategoryForParticipant({ dob, gender, ageCategory }) {
  if (!dob || !ageCategory) return false;
  if (gender && !ALLOWED_GENDERS.includes(gender)) return false;

  return getAvailableAgeCategories({ dob, gender }).some(
    (cat) => cat.value === ageCategory
  );
}

export function isAllowedCategoryForParticipant({ dob, gender, category, ageCategory }) {
  if (!dob || !gender || !category) return false;
  if (!ALLOWED_GENDERS.includes(gender)) return false;

  const age = calculateAge(dob);
  if (age === null || age < 5 || age > 100) {
    return false;
  }

  if (ageCategory !== undefined && !isAllowedAgeCategoryForParticipant({ dob, gender, ageCategory })) {
    return false;
  }

  const expectedCategory = getAutoAssignedRaceCategory({ dob, gender });
  return Boolean(expectedCategory && expectedCategory.value === category);
}
