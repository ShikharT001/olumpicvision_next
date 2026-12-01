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

export function calculateAge(dob, referenceDate = new Date(MARATHON_EVENT.raceDateIso)) {
  const birthDate = dob instanceof Date ? dob : new Date(dob);

  if (Number.isNaN(birthDate.getTime())) {
    return null;
  }

  let age = referenceDate.getFullYear() - birthDate.getFullYear();
  const monthDiff = referenceDate.getMonth() - birthDate.getMonth();

  if (
    monthDiff < 0 ||
    (monthDiff === 0 && referenceDate.getDate() < birthDate.getDate())
  ) {
    age -= 1;
  }

  return age;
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

export function isAllowedCategoryForParticipant({ dob, gender, category }) {
  if (!dob || !gender || !category) return false;
  if (!ALLOWED_GENDERS.includes(gender)) return false;

  const age = calculateAge(dob);
  if (age === null || age < 5 || age > 100) {
    return false;
  }

  return RACE_CATEGORIES.some((cat) => cat.value === category);
}
