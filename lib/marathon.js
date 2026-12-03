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
  timeLabel: 'Morning 6:30 AM',
  venue: 'Rajguru H. M. Pandit Vidyalaya, Saphale (Ghat)',
  route: 'Rajguru Vidyalaya → Tandulwadi Ghat → Rajguru Vidyalaya',
  bannerImage: '/images/Marathon/Banner.jpeg',
  logos: {
    lionsInternational: '/images/Marathon/lion_international.jpeg',
    lionsClubSaphale: '/images/Marathon/lions_club.jpeg',
    collab: '/images/Marathon/collab.jpeg',
    olympicVision: '/images/brands/olympicvision.png',
  },
};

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

export const AGE_CATEGORIES = [
  {
    value: 'u14',
    shortLabel: 'U14',
    ageRangeLabel: '5–13 yrs',
    minAge: 5,
    maxAge: 13,
    badgeColor: '#db2777',
    description: 'Junior Youth Category (Under 14 years on race day)',
  },
  {
    value: 'u17',
    shortLabel: 'U17',
    ageRangeLabel: '14–16 yrs',
    minAge: 14,
    maxAge: 16,
    badgeColor: '#15803d',
    description: 'Sub-Junior / School Category (14 to 16 years on race day)',
  },
  {
    value: 'u19',
    shortLabel: 'U19',
    ageRangeLabel: '17–18 yrs',
    minAge: 17,
    maxAge: 18,
    badgeColor: '#ea580c',
    description: 'Junior / College Category (17 to 18 years on race day)',
  },
  {
    value: 'open',
    shortLabel: 'Open',
    ageRangeLabel: '19–34 yrs',
    minAge: 19,
    maxAge: 34,
    badgeColor: '#7e22ce',
    description: 'Open Adult Category (19 to 34 years on race day)',
  },
  {
    value: 'veterans',
    shortLabel: 'Veterans',
    ageRangeLabel: '35–49 yrs',
    minAge: 35,
    maxAge: 49,
    badgeColor: '#0284c7',
    description: 'Masters / Veterans Category (35 to 49 years on race day)',
  },
  {
    value: 'seniors',
    shortLabel: 'Seniors',
    ageRangeLabel: '50+ yrs',
    minAge: 50,
    maxAge: 100,
    badgeColor: '#b45309',
    description: 'Senior Runners Category (50 years & above on race day)',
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
    prefix = isYouth ? `${ageCat.shortLabel} Boys` : `Men's ${ageCat.shortLabel}`;
  } else if (gender === 'female') {
    prefix = isYouth ? `${ageCat.shortLabel} Girls` : `Women's ${ageCat.shortLabel}`;
  }

  return `${prefix} (${ageCat.ageRangeLabel})`;
}

export function getAvailableAgeCategories({ dob, gender = '' } = {}) {
  if (!dob) return [];

  const age = calculateAge(dob);
  if (age === null || age < 5 || age > 100) {
    return [];
  }

  return AGE_CATEGORIES.filter((cat) => age >= cat.minAge && age <= cat.maxAge).map((cat) => ({
    ...cat,
    label: getAgeCategoryDisplayLabel(cat, gender),
  }));
}

export function getAutoAssignedAgeCategory({ dob, gender = '' } = {}) {
  return getAvailableAgeCategories({ dob, gender })[0] || null;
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

  return RACE_CATEGORIES.some((cat) => cat.value === category);
}
