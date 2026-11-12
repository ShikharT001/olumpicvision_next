
// =======================================================
// MULTI-SPORT AUCTION SYSTEM — DATABASE & SERVICE LAYER
// Handles Tournaments, Sports, Teams, Players, Bids, and
// Live Podium State across Volleyball, Football, Kabaddi,
// Kho-Kho, Cricket, Badminton, and custom sports.
// =======================================================

import {
  getAllSports,
  getSportById,
  normalizeCategory,
  formatCategoryLabel,
  getEffectiveCategoryLimits,
  getMaxBidLimit,
  computeSquadReserveNeeded,
  calculateMaxAffordableBid,
  getSquadMinBaseTotal,
  normalizeGender,
  getCategoryBasePrice,
  splitPurchaseAmount,
  calculateTeamFinancials,
  DEFAULT_TOTAL_PURSE,
  DEFAULT_BASE_PURSE,
  DEFAULT_EXTRA_PURSE,
  DEFAULT_MENS_CATEGORY_LIMITS,
  DEFAULT_MENS_PURSE,
  DEFAULT_MENS_MAX_BID,
  DEFAULT_WOMENS_PURSE,
  DEFAULT_WOMENS_MAX_BID,
} from './sports-config.js';
import { getPool, getDbClient } from './postgres.js';

const g = globalThis;
if (!g.__multiSportAuctionStore__) g.__multiSportAuctionStore__ = null;
if (!g.__auctionNotifications__) g.__auctionNotifications__ = {};
if (!g.__auctionNotificationHistory__) g.__auctionNotificationHistory__ = {};

// ── Ultra-fast In-Memory Caches for live auction synchronization ─────────────
const liveStateCache = new Map(); // tournamentId -> { data, expiresAt }
const teamsCache = new Map();      // tournamentId -> { data, expiresAt }
const tournamentCache = new Map(); // tournamentId -> { data, expiresAt }
let tournamentsListCache = { data: null, expiresAt: 0 };

export function invalidateAuctionCaches(tournamentId = null) {
  if (tournamentId) {
    const cleanId = String(tournamentId).toLowerCase();
    liveStateCache.delete(cleanId);
    teamsCache.delete(cleanId);
    tournamentCache.delete(cleanId);
  } else {
    liveStateCache.clear();
    teamsCache.clear();
    tournamentCache.clear();
  }
  tournamentsListCache.data = null;
  tournamentsListCache.expiresAt = 0;
}

export function enrichTeamFinancials(team) {
  if (!team) return team;
  const fin = calculateTeamFinancials(team);
  return {
    ...team,
    initial_purse: fin.initialTotalPurse,
    remaining_purse: fin.remainingPurse,
    initial_base_purse: fin.initialBasePurse,
    remaining_base_purse: fin.remainingBasePurse,
    base_spent: fin.baseSpent,
    initial_extra_purse: fin.initialExtraPurse,
    remaining_extra_purse: fin.remainingExtraPurse,
    extra_spent: fin.extraSpent,
    total_spent: fin.totalSpent,
    is_extra_limit_reached: fin.isExtraLimitReached,
    is_total_limit_reached: fin.isTotalLimitReached,
  };
}

const DEFAULT_TOURNAMENT_ID = '00000000-0000-0000-0000-000000000001';
const FOOTBALL_TOURNAMENT_ID = '00000000-0000-0000-0000-000000000002';
const KABADDI_TOURNAMENT_ID = '00000000-0000-0000-0000-000000000003';
const KHOKHO_TOURNAMENT_ID = '00000000-0000-0000-0000-000000000004';
const CRICKET_TOURNAMENT_ID = '00000000-0000-0000-0000-000000000005';
const BADMINTON_TOURNAMENT_ID = '00000000-0000-0000-0000-000000000006';

const DEFAULT_PLAYER_PHOTOS = {
  'player-vb-1': '/images/volleyball/image4.jpeg',
  'player-vb-2': '/images/volleyball/image7.jpeg',
  'player-vb-3': '/images/volleyball/image8.jpeg',
  'player-vb-4': '/images/volleyball/image9.jpeg',
  'player-vb-5': '/images/volleyball/image10.jpeg',
  'player-vb-6': '/images/volleyball/image11.jpeg',
  'player-vb-7': '/images/volleyball/image4.jpeg',
  'player-vb-8': '/images/volleyball/image7.jpeg',
};

// Seed starter data across games so every sport has instant live capability
function initMultiSportMemoryStore() {
  if (g.__multiSportAuctionStore__) return g.__multiSportAuctionStore__;

  // 1. Initial Tournaments
  const sampleTournaments = [
    {
      id: DEFAULT_TOURNAMENT_ID,
      sport_id: 'volleyball',
      sport_name: 'Volleyball',
      tournament_name: 'Palghar District Volleyball League 2026/27',
      slug: 'pdvl-2026',
      season_year: '2026/27',
      venue: 'Palghar District Sports Complex, Palghar',
      banner_url: '',
      default_purse: 25000,
      default_base_purse: 11400,
      default_extra_purse: 13600,
      max_bid_per_player: 11400,
      min_bid_increment: 100,
      min_squad_size: 8,
      max_squad_size: 12,
      status: 'active',
      created_at: new Date('2026-01-10').toISOString(),
    },
    {
      id: FOOTBALL_TOURNAMENT_ID,
      sport_id: 'football',
      sport_name: 'Football',
      tournament_name: 'Palghar District Premier Football Cup 2026',
      slug: 'pdfc-2026',
      season_year: '2026/27',
      venue: 'Tarapur Atomic Arena, Boisar',
      banner_url: '',
      default_purse: 200000,
      min_bid_increment: 1000,
      min_squad_size: 11,
      max_squad_size: 18,
      status: 'active',
      created_at: new Date('2026-01-15').toISOString(),
    },
    {
      id: KABADDI_TOURNAMENT_ID,
      sport_id: 'kabaddi',
      sport_name: 'Kabaddi',
      tournament_name: 'Palghar Pro Kabaddi League Championship 2026',
      slug: 'ppkc-2026',
      season_year: 'Season 4',
      venue: 'Manor Sports Pavilion, Manor',
      banner_url: '',
      default_purse: 150000,
      min_bid_increment: 500,
      min_squad_size: 7,
      max_squad_size: 14,
      status: 'active',
      created_at: new Date('2026-01-20').toISOString(),
    },
    {
      id: KHOKHO_TOURNAMENT_ID,
      sport_id: 'khokho',
      sport_name: 'Kho-Kho',
      tournament_name: 'Maharashtra State District Kho-Kho Trophy 2026',
      slug: 'dkkc-2026',
      season_year: '2026',
      venue: 'Dahanu Coastal Grounds, Dahanu',
      banner_url: '',
      default_purse: 100000,
      min_bid_increment: 500,
      min_squad_size: 9,
      max_squad_size: 15,
      status: 'active',
      created_at: new Date('2026-02-01').toISOString(),
    },
    {
      id: CRICKET_TOURNAMENT_ID,
      sport_id: 'cricket',
      sport_name: 'Cricket',
      tournament_name: 'Palghar Super League T20 Championship 2026',
      slug: 'psl-t20-2026',
      season_year: '2026',
      venue: 'Kelva Green Oval, Kelva',
      banner_url: '',
      default_purse: 500000,
      min_bid_increment: 2000,
      min_squad_size: 11,
      max_squad_size: 16,
      status: 'active',
      created_at: new Date('2026-02-05').toISOString(),
    },
    {
      id: BADMINTON_TOURNAMENT_ID,
      sport_id: 'badminton',
      sport_name: 'Badminton',
      tournament_name: 'District Badminton Super Series 2026',
      slug: 'dbss-2026',
      season_year: '2026',
      venue: 'Virar Indoor Badminton Stadium, Virar',
      banner_url: '',
      default_purse: 100000,
      min_bid_increment: 500,
      min_squad_size: 4,
      max_squad_size: 8,
      status: 'active',
      created_at: new Date('2026-02-10').toISOString(),
    },
  ];

  sampleTournaments.forEach((t) => {
    if (!t.category_limits) {
      t.category_limits = { ...DEFAULT_MENS_CATEGORY_LIMITS };
    }
    if (!t.max_bid_per_player) {
      t.max_bid_per_player = t.default_purse || 11400;
    }
  });
  const sampleTeams = [
    // Volleyball (PDVL) Teams
    {
      id: 'team-vb-1',
      tournament_id: DEFAULT_TOURNAMENT_ID,
      team_name: 'Palghar Smashers',
      team_code: 'PSM',
      owner_name: 'Sunil Patil',
      coach_name: 'Rajesh Gharat',
      logo_url: '',
      primary_color: '#f59e0b',
      initial_purse: 25000,
      remaining_purse: 25000,
      initial_base_purse: 11400,
      remaining_base_purse: 11400,
      initial_extra_purse: 13600,
      remaining_extra_purse: 13600,
      min_squad_size: 8,
      max_squad_size: 12,
      display_order: 1,
      is_active: true,
    },
    {
      id: 'team-vb-2',
      tournament_id: DEFAULT_TOURNAMENT_ID,
      team_name: 'Boisar Blasters',
      team_code: 'BBL',
      owner_name: 'Mahesh Tare',
      coach_name: 'Pravin Raut',
      logo_url: '',
      primary_color: '#06b6d4',
      initial_purse: 25000,
      remaining_purse: 25000,
      initial_base_purse: 11400,
      remaining_base_purse: 11400,
      initial_extra_purse: 13600,
      remaining_extra_purse: 13600,
      min_squad_size: 8,
      max_squad_size: 12,
      display_order: 2,
      is_active: true,
    },
    {
      id: 'team-vb-3',
      tournament_id: DEFAULT_TOURNAMENT_ID,
      team_name: 'Dahanu Spikers',
      team_code: 'DSP',
      owner_name: 'Ketan Vaze',
      coach_name: 'Amol More',
      logo_url: '',
      primary_color: '#10b981',
      initial_purse: 25000,
      remaining_purse: 25000,
      initial_base_purse: 11400,
      remaining_base_purse: 11400,
      initial_extra_purse: 13600,
      remaining_extra_purse: 13600,
      min_squad_size: 8,
      max_squad_size: 12,
      display_order: 3,
      is_active: true,
    },
    {
      id: 'team-vb-4',
      tournament_id: DEFAULT_TOURNAMENT_ID,
      team_name: 'Manor Aces',
      team_code: 'MAC',
      owner_name: 'Sachin Jadhav',
      coach_name: 'Devendra Koli',
      logo_url: '',
      primary_color: '#8b5cf6',
      initial_purse: 25000,
      remaining_purse: 25000,
      initial_base_purse: 11400,
      remaining_base_purse: 11400,
      initial_extra_purse: 13600,
      remaining_extra_purse: 13600,
      min_squad_size: 8,
      max_squad_size: 12,
      display_order: 4,
      is_active: true,
    },
    {
      id: 'team-vb-5',
      tournament_id: DEFAULT_TOURNAMENT_ID,
      team_name: 'Tarapur Warriors',
      team_code: 'TWR',
      owner_name: 'Vikram Thakur',
      coach_name: 'Ajay Shinde',
      logo_url: '',
      primary_color: '#ef4444',
      initial_purse: 25000,
      remaining_purse: 25000,
      initial_base_purse: 11400,
      remaining_base_purse: 11400,
      initial_extra_purse: 13600,
      remaining_extra_purse: 13600,
      min_squad_size: 8,
      max_squad_size: 12,
      display_order: 5,
      is_active: true,
    },
    {
      id: 'team-vb-6',
      tournament_id: DEFAULT_TOURNAMENT_ID,
      team_name: 'Virar Kings',
      team_code: 'VKG',
      owner_name: 'Anand Mishra',
      coach_name: 'Suresh Nair',
      logo_url: '',
      primary_color: '#ec4899',
      initial_purse: 25000,
      remaining_purse: 25000,
      initial_base_purse: 11400,
      remaining_base_purse: 11400,
      initial_extra_purse: 13600,
      remaining_extra_purse: 13600,
      min_squad_size: 8,
      max_squad_size: 12,
      display_order: 6,
      is_active: true,
    },

    // Football Teams
    {
      id: 'team-fb-1',
      tournament_id: FOOTBALL_TOURNAMENT_ID,
      team_name: 'Coastal Strikers FC',
      team_code: 'CSF',
      owner_name: 'Farooq Merchant',
      coach_name: 'Alberto Gomes',
      primary_color: '#10b981',
      initial_purse: 200000,
      remaining_purse: 200000,
      min_squad_size: 11,
      max_squad_size: 18,
      display_order: 1,
      is_active: true,
    },
    {
      id: 'team-fb-2',
      tournament_id: FOOTBALL_TOURNAMENT_ID,
      team_name: 'Sahyadri United',
      team_code: 'SUN',
      owner_name: 'Rohan Deshmukh',
      coach_name: 'Ganesh Sawant',
      primary_color: '#2563eb',
      initial_purse: 200000,
      remaining_purse: 200000,
      min_squad_size: 11,
      max_squad_size: 18,
      display_order: 2,
      is_active: true,
    },
    {
      id: 'team-fb-3',
      tournament_id: FOOTBALL_TOURNAMENT_ID,
      team_name: 'Palghar Blue Tigers',
      team_code: 'PBT',
      owner_name: 'Nitin Meher',
      coach_name: 'Sanjay Bhoir',
      primary_color: '#06b6d4',
      initial_purse: 200000,
      remaining_purse: 200000,
      min_squad_size: 11,
      max_squad_size: 18,
      display_order: 3,
      is_active: true,
    },
    {
      id: 'team-fb-4',
      tournament_id: FOOTBALL_TOURNAMENT_ID,
      team_name: 'Tarapur Titans FC',
      team_code: 'TTF',
      owner_name: 'Vivek Joshi',
      coach_name: 'Denzil Dsouza',
      primary_color: '#ea580c',
      initial_purse: 200000,
      remaining_purse: 200000,
      min_squad_size: 11,
      max_squad_size: 18,
      display_order: 4,
      is_active: true,
    },

    // Kabaddi Teams
    {
      id: 'team-kb-1',
      tournament_id: KABADDI_TOURNAMENT_ID,
      team_name: 'Dahanu Dhurandhar',
      team_code: 'DDH',
      owner_name: 'Baban Patil',
      coach_name: 'Shrikant Jadhav',
      primary_color: '#dc2626',
      initial_purse: 150000,
      remaining_purse: 150000,
      min_squad_size: 7,
      max_squad_size: 14,
      display_order: 1,
      is_active: true,
    },
    {
      id: 'team-kb-2',
      tournament_id: KABADDI_TOURNAMENT_ID,
      team_name: 'Boisar Bulls',
      team_code: 'BBU',
      owner_name: 'Ajit Tamore',
      coach_name: 'Pandurang Koli',
      primary_color: '#f59e0b',
      initial_purse: 150000,
      remaining_purse: 150000,
      min_squad_size: 7,
      max_squad_size: 14,
      display_order: 2,
      is_active: true,
    },
    {
      id: 'team-kb-3',
      tournament_id: KABADDI_TOURNAMENT_ID,
      team_name: 'Palghar Panthers',
      team_code: 'PAN',
      owner_name: 'Dinesh Chaudhari',
      coach_name: 'Ramdas Gharat',
      primary_color: '#7c3aed',
      initial_purse: 150000,
      remaining_purse: 150000,
      min_squad_size: 7,
      max_squad_size: 14,
      display_order: 3,
      is_active: true,
    },
    {
      id: 'team-kb-4',
      tournament_id: KABADDI_TOURNAMENT_ID,
      team_name: 'Manor Marathas',
      team_code: 'MMR',
      owner_name: 'Kashinath Pawar',
      coach_name: 'Vilas Mhatre',
      primary_color: '#ea580c',
      initial_purse: 150000,
      remaining_purse: 150000,
      min_squad_size: 7,
      max_squad_size: 14,
      display_order: 4,
      is_active: true,
    },

    // Cricket Teams
    {
      id: 'team-cr-1',
      tournament_id: CRICKET_TOURNAMENT_ID,
      team_name: 'Palghar Super Kings',
      team_code: 'PSK',
      owner_name: 'Hemant Patil',
      coach_name: 'Vinit Indulkar',
      primary_color: '#eab308',
      initial_purse: 500000,
      remaining_purse: 500000,
      min_squad_size: 11,
      max_squad_size: 16,
      display_order: 1,
      is_active: true,
    },
    {
      id: 'team-cr-2',
      tournament_id: CRICKET_TOURNAMENT_ID,
      team_name: 'Boisar Royals',
      team_code: 'BRO',
      owner_name: 'Ashok Shah',
      coach_name: 'Pradeep Sundaram',
      primary_color: '#2563eb',
      initial_purse: 500000,
      remaining_purse: 500000,
      min_squad_size: 11,
      max_squad_size: 16,
      display_order: 2,
      is_active: true,
    },
    {
      id: 'team-cr-3',
      tournament_id: CRICKET_TOURNAMENT_ID,
      team_name: 'Dahanu Indians',
      team_code: 'DIN',
      owner_name: 'Chetan Vaze',
      coach_name: 'Sagar Naik',
      primary_color: '#0284c7',
      initial_purse: 500000,
      remaining_purse: 500000,
      min_squad_size: 11,
      max_squad_size: 16,
      display_order: 3,
      is_active: true,
    },

    // Kho-Kho Teams
    {
      id: 'team-kk-1',
      tournament_id: KHOKHO_TOURNAMENT_ID,
      team_name: 'Palghar Chasers',
      team_code: 'PCH',
      owner_name: 'Narendra Tandel',
      coach_name: 'Santosh Kadam',
      primary_color: '#8b5cf6',
      initial_purse: 100000,
      remaining_purse: 100000,
      min_squad_size: 9,
      max_squad_size: 15,
      display_order: 1,
      is_active: true,
    },
    {
      id: 'team-kk-2',
      tournament_id: KHOKHO_TOURNAMENT_ID,
      team_name: 'Sahyadri Runners',
      team_code: 'SRU',
      owner_name: 'Bhushan Patil',
      coach_name: 'Umesh More',
      primary_color: '#10b981',
      initial_purse: 100000,
      remaining_purse: 100000,
      min_squad_size: 9,
      max_squad_size: 15,
      display_order: 2,
      is_active: true,
    },

    // Badminton Teams
    {
      id: 'team-bm-1',
      tournament_id: BADMINTON_TOURNAMENT_ID,
      team_name: 'Palghar Smash Masters',
      team_code: 'PSM',
      owner_name: 'Deepak Merchant',
      coach_name: 'Arun Gawade',
      primary_color: '#ec4899',
      initial_purse: 100000,
      remaining_purse: 100000,
      min_squad_size: 4,
      max_squad_size: 8,
      display_order: 1,
      is_active: true,
    },
    {
      id: 'team-bm-2',
      tournament_id: BADMINTON_TOURNAMENT_ID,
      team_name: 'Shuttle Stars Boisar',
      team_code: 'SSB',
      owner_name: 'Kavita Tare',
      coach_name: 'Nitin Sawant',
      primary_color: '#06b6d4',
      initial_purse: 100000,
      remaining_purse: 100000,
      min_squad_size: 4,
      max_squad_size: 8,
      display_order: 2,
      is_active: true,
    },
  ];

  // 3. Initial Players across tournaments
  const samplePlayers = [
    // Volleyball (PDVL) Players
    {
      id: 'player-vb-1',
      tournament_id: DEFAULT_TOURNAMENT_ID,
      playerno: 1,
      full_name: 'Pratik Patil',
      photo_url: '/images/volleyball/image4.jpeg',
      playing_position: 'outside_hitter',
      player_category: 'icon_player',
      height_cm: 188,
      weight_kg: 78,
      team_name: 'Tarapur Club',
      district: 'Palghar',
      lot_number: 1,
      player_grade: 'Icon',
      base_price: 2000,
      current_bid: 0,
      sold_price: null,
      sold_to_team_id: null,
      auction_status: 'on_hammer',
      bidding_order: 1,
      bid_count: 0,
    },
    {
      id: 'player-vb-2',
      tournament_id: DEFAULT_TOURNAMENT_ID,
      playerno: 2,
      full_name: 'Sanket Gharat',
      photo_url: '/images/volleyball/image7.jpeg',
      playing_position: 'setter',
      player_category: 'icon_player',
      height_cm: 182,
      weight_kg: 72,
      team_name: 'Boisar Gymkhana',
      district: 'Palghar',
      lot_number: 1,
      player_grade: 'Icon',
      base_price: 2000,
      current_bid: 0,
      sold_price: null,
      sold_to_team_id: null,
      auction_status: 'queued',
      bidding_order: 2,
      bid_count: 0,
    },
    {
      id: 'player-vb-3',
      tournament_id: DEFAULT_TOURNAMENT_ID,
      playerno: 3,
      full_name: 'Mayur Raut',
      photo_url: '/images/volleyball/image8.jpeg',
      playing_position: 'middle_blocker',
      player_category: 'open',
      height_cm: 194,
      weight_kg: 84,
      team_name: 'Palghar Warriors',
      district: 'Palghar',
      lot_number: 2,
      player_grade: 'Grade A',
      base_price: 1000,
      current_bid: 0,
      sold_price: null,
      sold_to_team_id: null,
      auction_status: 'queued',
      bidding_order: 3,
      bid_count: 0,
    },
    {
      id: 'player-vb-4',
      tournament_id: DEFAULT_TOURNAMENT_ID,
      playerno: 4,
      full_name: 'Chetan Koli',
      photo_url: '/images/volleyball/image9.jpeg',
      playing_position: 'libero',
      player_category: 'open',
      height_cm: 172,
      weight_kg: 66,
      team_name: 'Kelva Tigers',
      district: 'Palghar',
      lot_number: 2,
      player_grade: 'Grade A',
      base_price: 1000,
      current_bid: 0,
      sold_price: null,
      sold_to_team_id: null,
      auction_status: 'queued',
      bidding_order: 4,
      bid_count: 0,
    },
    {
      id: 'player-vb-5',
      tournament_id: DEFAULT_TOURNAMENT_ID,
      playerno: 5,
      full_name: 'Akshay Vaze',
      photo_url: '/images/volleyball/image10.jpeg',
      playing_position: 'opposite_hitter',
      player_category: 'u19',
      height_cm: 185,
      weight_kg: 74,
      team_name: 'Dahanu Rising Stars',
      district: 'Palghar',
      lot_number: 3,
      player_grade: 'Grade B',
      base_price: 700,
      current_bid: 0,
      sold_price: null,
      sold_to_team_id: null,
      auction_status: 'queued',
      bidding_order: 5,
      bid_count: 0,
    },
    {
      id: 'player-vb-6',
      tournament_id: DEFAULT_TOURNAMENT_ID,
      playerno: 6,
      full_name: 'Tanmay Gharat',
      photo_url: '/images/volleyball/image11.jpeg',
      playing_position: 'outside_hitter',
      player_category: 'u19',
      height_cm: 180,
      weight_kg: 70,
      team_name: 'Boisar Youth Club',
      district: 'Palghar',
      lot_number: 3,
      player_grade: 'Grade B',
      base_price: 700,
      current_bid: 0,
      sold_price: null,
      sold_to_team_id: null,
      auction_status: 'queued',
      bidding_order: 6,
      bid_count: 0,
    },
    {
      id: 'player-vb-7',
      tournament_id: DEFAULT_TOURNAMENT_ID,
      playerno: 7,
      full_name: 'Aditya Tandel',
      photo_url: '/images/team1.jpeg',
      playing_position: 'setter',
      player_category: 'u14',
      height_cm: 168,
      weight_kg: 58,
      team_name: 'Satpati Junior Academy',
      district: 'Palghar',
      lot_number: 4,
      player_grade: 'Grade C',
      base_price: 300,
      current_bid: 0,
      sold_price: null,
      sold_to_team_id: null,
      auction_status: 'queued',
      bidding_order: 7,
      bid_count: 0,
    },
    {
      id: 'player-vb-8',
      tournament_id: DEFAULT_TOURNAMENT_ID,
      playerno: 8,
      full_name: 'Omkar Tamore',
      photo_url: '/images/team2.jpeg',
      playing_position: 'middle_blocker',
      player_category: 'u14',
      height_cm: 175,
      weight_kg: 62,
      team_name: 'Tarapur Juniors',
      district: 'Palghar',
      lot_number: 4,
      player_grade: 'Grade C',
      base_price: 300,
      current_bid: 0,
      sold_price: null,
      sold_to_team_id: null,
      auction_status: 'queued',
      bidding_order: 8,
      bid_count: 0,
    },

    // Football Players
    {
      id: 'player-fb-1',
      tournament_id: FOOTBALL_TOURNAMENT_ID,
      full_name: 'Rahul Fernandes',
      playing_position: 'striker',
      player_category: 'icon_player',
      height_cm: 181,
      weight_kg: 76,
      team_name: 'St. John FC',
      district: 'Palghar',
      lot_number: 1,
      player_grade: 'Icon',
      base_price: 10000,
      current_bid: 0,
      sold_price: null,
      sold_to_team_id: null,
      auction_status: 'queued',
      bidding_order: 1,
      bid_count: 0,
    },
    {
      id: 'player-fb-2',
      tournament_id: FOOTBALL_TOURNAMENT_ID,
      full_name: 'Amir Shaikh',
      playing_position: 'attacking_midfielder',
      player_category: 'senior_open',
      height_cm: 175,
      weight_kg: 69,
      team_name: 'Palghar Youth Academy',
      district: 'Palghar',
      lot_number: 2,
      player_grade: 'Grade A',
      base_price: 5000,
      current_bid: 0,
      sold_price: null,
      sold_to_team_id: null,
      auction_status: 'queued',
      bidding_order: 2,
      bid_count: 0,
    },
    {
      id: 'player-fb-3',
      tournament_id: FOOTBALL_TOURNAMENT_ID,
      full_name: 'David Mendonca',
      playing_position: 'goalkeeper',
      player_category: 'senior_open',
      height_cm: 188,
      weight_kg: 82,
      team_name: 'Boisar Rangers',
      district: 'Palghar',
      lot_number: 2,
      player_grade: 'Grade A',
      base_price: 6000,
      current_bid: 0,
      sold_price: null,
      sold_to_team_id: null,
      auction_status: 'queued',
      bidding_order: 3,
      bid_count: 0,
    },

    // Kabaddi Players
    {
      id: 'player-kb-1',
      tournament_id: KABADDI_TOURNAMENT_ID,
      full_name: 'Babanrao Shinde',
      playing_position: 'right_raider',
      player_category: 'icon_player',
      height_cm: 180,
      weight_kg: 80,
      team_name: 'Jai Bajrang Kreeda Mandal',
      district: 'Palghar',
      lot_number: 1,
      player_grade: 'Icon',
      base_price: 8000,
      current_bid: 0,
      sold_price: null,
      sold_to_team_id: null,
      auction_status: 'queued',
      bidding_order: 1,
      bid_count: 0,
    },
    {
      id: 'player-kb-2',
      tournament_id: KABADDI_TOURNAMENT_ID,
      full_name: 'Ganesh Kadu',
      playing_position: 'right_corner',
      player_category: 'grade_a',
      height_cm: 176,
      weight_kg: 78,
      team_name: 'Veer Maratha Dahanu',
      district: 'Palghar',
      lot_number: 2,
      player_grade: 'Grade A',
      base_price: 4000,
      current_bid: 0,
      sold_price: null,
      sold_to_team_id: null,
      auction_status: 'queued',
      bidding_order: 2,
      bid_count: 0,
    },

    // Cricket Players
    {
      id: 'player-cr-1',
      tournament_id: CRICKET_TOURNAMENT_ID,
      full_name: 'Aditya Tare Patil',
      playing_position: 'wicketkeeper_batter',
      player_category: 'icon_player',
      height_cm: 178,
      weight_kg: 75,
      team_name: 'Palghar Cricket Club',
      district: 'Palghar',
      lot_number: 1,
      player_grade: 'Icon',
      base_price: 25000,
      current_bid: 0,
      sold_price: null,
      sold_to_team_id: null,
      auction_status: 'queued',
      bidding_order: 1,
      bid_count: 0,
    },
    {
      id: 'player-cr-2',
      tournament_id: CRICKET_TOURNAMENT_ID,
      full_name: 'Omkar Jadhav',
      playing_position: 'pace_bowler',
      player_category: 'grade_a',
      height_cm: 186,
      weight_kg: 79,
      team_name: 'Tarapur Speedsters',
      district: 'Palghar',
      lot_number: 2,
      player_grade: 'Grade A',
      base_price: 15000,
      current_bid: 0,
      sold_price: null,
      sold_to_team_id: null,
      auction_status: 'queued',
      bidding_order: 2,
      bid_count: 0,
    },
  ];

  g.__multiSportAuctionStore__ = {
    tournaments: sampleTournaments,
    teams: sampleTeams,
    players: samplePlayers,
    bids: [],
    history: [],
    states: {}, // Scoped by tournament_id
  };

  return g.__multiSportAuctionStore__;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const tournamentUuidCache = new Map([
  ['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001'],
  ['pdvl-2026', '00000000-0000-0000-0000-000000000001'],
  ['00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002'],
  ['pdfc-2026', '00000000-0000-0000-0000-000000000002'],
  ['00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000003'],
  ['ppkc-2026', '00000000-0000-0000-0000-000000000003'],
  ['00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000004'],
  ['dkkc-2026', '00000000-0000-0000-0000-000000000004'],
  ['00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000005'],
  ['psl-t20-2026', '00000000-0000-0000-0000-000000000005'],
  ['00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000006'],
  ['dbss-2026', '00000000-0000-0000-0000-000000000006'],
]);

export function resolveTournamentUuidSync(identifier) {
  if (!identifier) return DEFAULT_TOURNAMENT_ID;
  const clean = String(identifier).trim().toLowerCase();
  if (tournamentUuidCache.has(clean)) return tournamentUuidCache.get(clean);
  if (UUID_REGEX.test(clean)) return clean;
  const store = initMultiSportMemoryStore();
  const match = store.tournaments.find(
    (t) => String(t.id).toLowerCase() === clean || String(t.slug).toLowerCase() === clean
  );
  return match ? match.id : clean;
}

export async function resolveTournamentUuid(identifier) {
  if (!identifier) return DEFAULT_TOURNAMENT_ID;
  const clean = String(identifier).trim().toLowerCase();

  if (tournamentUuidCache.has(clean)) {
    return tournamentUuidCache.get(clean);
  }

  if (UUID_REGEX.test(clean)) {
    tournamentUuidCache.set(clean, clean);
    return clean;
  }

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        const res = await client.query(
          `SELECT id, slug FROM auction_tournaments WHERE LOWER(slug) = $1 OR id::text = $1 LIMIT 1`,
          [clean]
        );
        if (res.rows[0]) {
          const uuid = res.rows[0].id;
          tournamentUuidCache.set(clean, uuid);
          if (res.rows[0].slug) {
            tournamentUuidCache.set(res.rows[0].slug.toLowerCase(), uuid);
          }
          return uuid;
        }
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB resolveTournamentUuid failed:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  const match = store.tournaments.find(
    (t) => String(t.id).toLowerCase() === clean || String(t.slug).toLowerCase() === clean
  );
  if (match) {
    tournamentUuidCache.set(clean, match.id);
    return match.id;
  }

  return clean;
}

function getMemoryTournamentState(tournamentId = DEFAULT_TOURNAMENT_ID) {
  const targetId = resolveTournamentUuidSync(tournamentId);
  const store = initMultiSportMemoryStore();
  if (!store.states[targetId]) {
    const firstPlayer = store.players.find(
      (p) => String(p.tournament_id) === String(targetId) && (p.auction_status === 'on_hammer' || p.auction_status === 'queued')
    );
    if (firstPlayer) {
      firstPlayer.auction_status = 'on_hammer';
    }
    store.states[targetId] = {
      active_player_id: firstPlayer ? firstPlayer.id : null,
      current_highest_bid: 0,
      current_highest_team_id: null,
      bid_increment: 500,
      hammer_stage: 0,
      stage_view: 'podium',
      pool_num_pools: 2,
      pool_spin_event: null,
      is_paused: false,
      last_action: firstPlayer ? `Now on hammer: ${firstPlayer.full_name} (Base ₹${Number(firstPlayer.base_price).toLocaleString('en-IN')})` : 'Auction system ready',
      last_notification: null,
      updated_at: new Date().toISOString(),
    };
  }
  return store.states[targetId];
}

async function hasDbConnection() {
  const connStr = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  return Boolean(connStr && connStr.trim().length > 0);
}

// ── TOURNAMENTS & SPORTS API ──────────────────────────────────────────────

export async function getSports() {
  const allSports = getAllSports();
  const tournaments = await getTournaments();

  // Attach live tournament counts to each sport
  return allSports.map((sport) => {
    const sportTournaments = tournaments.filter((t) => t.sport_id === sport.id);
    return {
      ...sport,
      tournamentsCount: sportTournaments.length,
      tournaments: sportTournaments,
    };
  });
}

export async function getTournaments(sportId = null) {
  if (sportId && sportId.toLowerCase() !== 'volleyball') {
    return [];
  }

  if (tournamentsListCache.data && tournamentsListCache.expiresAt > Date.now()) {
    return tournamentsListCache.data;
  }

  if (await hasDbConnection()) {
    try {
      const pool = getPool();
      let sql = `
        SELECT t.*,
          COUNT(DISTINCT tm.id)::int as teams_count,
          COUNT(DISTINCT p.id)::int as players_count,
          COUNT(DISTINCT p.id) FILTER (WHERE p.auction_status = 'sold')::int as sold_players_count
        FROM auction_tournaments t
        LEFT JOIN auction_teams tm ON tm.tournament_id = t.id AND tm.is_active = true
        LEFT JOIN auction_players p ON p.tournament_id = t.id
        WHERE LOWER(t.sport_id) = 'volleyball'
        GROUP BY t.id
        ORDER BY t.created_at DESC
      `;

      const res = await pool.query(sql);
      tournamentsListCache = { data: res.rows, expiresAt: Date.now() + 15000 };
      return res.rows;
    } catch (err) {
      console.warn('[auction-db] DB getTournaments failed, using memory store:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  let list = store.tournaments.filter((t) => t.sport_id.toLowerCase() === 'volleyball');

  const result = list.map((t) => {
    const teams = store.teams.filter((tm) => tm.tournament_id === t.id && tm.is_active !== false);
    const players = store.players.filter((p) => p.tournament_id === t.id);
    const sold = players.filter((p) => p.auction_status === 'sold');
    return {
      ...t,
      teams_count: teams.length,
      players_count: players.length,
      sold_players_count: sold.length,
    };
  });
  tournamentsListCache = { data: result, expiresAt: Date.now() + 15000 };
  return result;
}

export async function getTournamentById(tournamentId) {
  const cleanTarget = String(tournamentId || DEFAULT_TOURNAMENT_ID).trim().toLowerCase();

  const cached = tournamentCache.get(cleanTarget);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  if (await hasDbConnection()) {
    try {
      const pool = getPool();
      const res = await pool.query(
        `SELECT t.*,
          COUNT(DISTINCT tm.id)::int as teams_count,
          COUNT(DISTINCT p.id)::int as players_count
        FROM auction_tournaments t
        LEFT JOIN auction_teams tm ON tm.tournament_id = t.id AND tm.is_active = true
        LEFT JOIN auction_players p ON p.tournament_id = t.id
        WHERE t.id::text = $1 OR LOWER(t.slug) = LOWER($1)
        GROUP BY t.id`,
        [cleanTarget]
      );
      if (res.rows[0]) {
        const sport = getSportById(res.rows[0].sport_id);
        const data = { ...res.rows[0], sportConfig: sport };
        tournamentCache.set(cleanTarget, { data, expiresAt: Date.now() + 20000 });
        if (data.id) {
          tournamentCache.set(String(data.id).toLowerCase(), { data, expiresAt: Date.now() + 20000 });
        }
        if (data.slug) {
          tournamentCache.set(String(data.slug).toLowerCase(), { data, expiresAt: Date.now() + 20000 });
        }
        return data;
      }
    } catch (err) {
      console.warn('[auction-db] DB getTournamentById failed, using memory store:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  const match = store.tournaments.find(
    (t) => String(t.id).toLowerCase() === cleanTarget || String(t.slug).toLowerCase() === cleanTarget
  ) || store.tournaments[0] || null;

  if (!match) return null;

  const teams = store.teams.filter((t) => t.tournament_id === match.id && t.is_active !== false);
  const players = store.players.filter((p) => p.tournament_id === match.id);
  const sport = getSportById(match.sport_id);

  const data = {
    ...match,
    teams_count: teams.length,
    players_count: players.length,
    sportConfig: sport,
  };
  tournamentCache.set(cleanTarget, { data, expiresAt: Date.now() + 20000 });
  return data;
}

export async function createTournament(data) {
  const sportId = String(data.sport_id || 'volleyball').trim().toLowerCase();
  const sport = getSportById(sportId);
  const tournamentName = String(data.tournament_name || '').trim();
  if (!tournamentName) throw new Error('Tournament name is required');

  const slug = String(
    data.slug || tournamentName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
  );
  const seasonYear = String(data.season_year || '2026/27').trim();
  const venue = data.venue?.trim() || null;
  const bannerUrl = data.banner_url?.trim() || null;
  const defaultPurse = Number(data.default_purse) || sport.defaultPurse || 11400;
  const minBidIncrement = Number(data.min_bid_increment) || sport.minBidIncrement || 100;
  const minSquadSize = Number(data.min_squad_size) || sport.minSquadSize || 8;
  const maxSquadSize = Number(data.max_squad_size) || sport.maxSquadSize || 12;
  const status = String(data.status || 'active').trim();
  const categoryLimits = data.category_limits !== undefined ? data.category_limits : { ...DEFAULT_MENS_CATEGORY_LIMITS };
  const maxBidPerPlayer = data.max_bid_per_player !== undefined && data.max_bid_per_player !== null
    ? Number(data.max_bid_per_player)
    : (defaultPurse || 11400);

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('ALTER TABLE auction_tournaments ADD COLUMN IF NOT EXISTS category_limits JSONB');
        await client.query('ALTER TABLE auction_tournaments ADD COLUMN IF NOT EXISTS max_bid_per_player NUMERIC');
        const res = await client.query(
          `INSERT INTO auction_tournaments (
            sport_id, sport_name, tournament_name, slug, season_year, venue,
            banner_url, default_purse, min_bid_increment, min_squad_size,
            max_squad_size, status, category_limits, max_bid_per_player
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14)
          RETURNING *`,
          [
            sportId,
            sport.name,
            tournamentName,
            slug,
            seasonYear,
            venue,
            bannerUrl,
            defaultPurse,
            minBidIncrement,
            minSquadSize,
            maxSquadSize,
            status,
            categoryLimits ? JSON.stringify(categoryLimits) : null,
            maxBidPerPlayer,
          ]
        );

        // Also guarantee an auction_state row for this tournament
        if (res.rows[0]) {
          await client.query(
            `INSERT INTO auction_state (tournament_id, current_highest_bid, bid_increment, hammer_stage, is_paused, last_action)
             VALUES ($1, 0, $2, 0, false, 'Auction System Ready')
             ON CONFLICT (id) DO NOTHING`,
            [res.rows[0].id, minBidIncrement]
          );
        }

        invalidateAuctionCaches();
        return res.rows[0];
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB createTournament failed, using memory store:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  const newTourn = {
    id: `tourn-${Date.now()}`,
    sport_id: sportId,
    sport_name: sport.name,
    tournament_name: tournamentName,
    slug,
    season_year: seasonYear,
    venue,
    banner_url: bannerUrl,
    default_purse: defaultPurse,
    min_bid_increment: minBidIncrement,
    min_squad_size: minSquadSize,
    max_squad_size: maxSquadSize,
    category_limits: categoryLimits,
    max_bid_per_player: maxBidPerPlayer,
    status,
    created_at: new Date().toISOString(),
    teams_count: 0,
    players_count: 0,
  };

  store.tournaments.unshift(newTourn);
  getMemoryTournamentState(newTourn.id);
  invalidateAuctionCaches();
  return newTourn;
}

export async function updateTournament(tournamentId, data) {
  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('ALTER TABLE auction_tournaments ADD COLUMN IF NOT EXISTS youtube_live_url TEXT');
        await client.query('ALTER TABLE auction_tournaments ADD COLUMN IF NOT EXISTS category_limits JSONB');
        await client.query('ALTER TABLE auction_tournaments ADD COLUMN IF NOT EXISTS max_bid_per_player NUMERIC');
        const res = await client.query(
          `UPDATE auction_tournaments SET
            tournament_name = COALESCE($2, tournament_name),
            season_year = COALESCE($3, season_year),
            venue = COALESCE($4, venue),
            default_purse = COALESCE($5, default_purse),
            min_bid_increment = COALESCE($6, min_bid_increment),
            min_squad_size = COALESCE($7, min_squad_size),
            max_squad_size = COALESCE($8, max_squad_size),
            status = COALESCE($9, status),
            youtube_live_url = CASE WHEN $10::text IS NOT NULL THEN $10::text ELSE youtube_live_url END,
            category_limits = CASE WHEN $11::text IS NOT NULL THEN $11::jsonb ELSE category_limits END,
            max_bid_per_player = COALESCE($12, max_bid_per_player),
            updated_at = NOW()
          WHERE id::text = $1 RETURNING *`,
          [
            String(tournamentId),
            data.tournament_name,
            data.season_year,
            data.venue,
            data.default_purse ? Number(data.default_purse) : null,
            data.min_bid_increment ? Number(data.min_bid_increment) : null,
            data.min_squad_size ? Number(data.min_squad_size) : null,
            data.max_squad_size ? Number(data.max_squad_size) : null,
            data.status,
            data.youtube_live_url !== undefined ? data.youtube_live_url : null,
            data.category_limits !== undefined ? JSON.stringify(data.category_limits) : null,
            data.max_bid_per_player !== undefined ? Number(data.max_bid_per_player) : null,
          ]
        );
        invalidateAuctionCaches(tournamentId);
        return res.rows[0];
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB updateTournament failed, using memory store:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  const tourn = store.tournaments.find((t) => String(t.id) === String(tournamentId));
  if (tourn) {
    if (data.tournament_name) tourn.tournament_name = data.tournament_name;
    if (data.season_year) tourn.season_year = data.season_year;
    if (data.venue !== undefined) tourn.venue = data.venue;
    if (data.default_purse) tourn.default_purse = Number(data.default_purse);
    if (data.min_bid_increment) tourn.min_bid_increment = Number(data.min_bid_increment);
    if (data.min_squad_size) tourn.min_squad_size = Number(data.min_squad_size);
    if (data.max_squad_size) tourn.max_squad_size = Number(data.max_squad_size);
    if (data.status) tourn.status = data.status;
    if (data.youtube_live_url !== undefined) tourn.youtube_live_url = data.youtube_live_url;
    if (data.category_limits !== undefined) tourn.category_limits = data.category_limits;
    if (data.max_bid_per_player !== undefined) tourn.max_bid_per_player = Number(data.max_bid_per_player);
  }
  invalidateAuctionCaches(tournamentId);
  return tourn;
}

export async function deleteTournament(tournamentId) {
  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('DELETE FROM auction_tournaments WHERE id::text = $1', [String(tournamentId)]);
        invalidateAuctionCaches(tournamentId);
        return { success: true };
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB deleteTournament failed, using memory store:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  store.tournaments = store.tournaments.filter((t) => String(t.id) !== String(tournamentId));
  store.teams = store.teams.filter((t) => String(t.tournament_id) !== String(tournamentId));
  store.players = store.players.filter((p) => String(p.tournament_id) !== String(tournamentId));
  delete store.states[tournamentId];
  invalidateAuctionCaches(tournamentId);
  return { success: true };
}

// ── TEAMS API ─────────────────────────────────────────────────────────────

export async function getAuctionTeams(tournamentId = null) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId);
  const cacheKey = String(targetTournamentId).toLowerCase();

  const cached = teamsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  if (await hasDbConnection()) {
    try {
      const pool = getPool();
      const teamsRes = await pool.query(
        `SELECT t.*, 
          COALESCE(json_agg(p.*) FILTER (WHERE p.id IS NOT NULL), '[]') as squad,
          COUNT(p.id)::int as squad_count
        FROM auction_teams t
        LEFT JOIN auction_players p ON p.sold_to_team_id = t.id
        WHERE t.is_active = true
          AND (t.tournament_id::text = $1 OR ($1 = '${DEFAULT_TOURNAMENT_ID}' AND t.tournament_id IS NULL))
        GROUP BY t.id
        ORDER BY t.display_order ASC, t.team_name ASC`,
        [String(targetTournamentId)]
      );
      const enrichedRows = teamsRes.rows.map(enrichTeamFinancials);
      teamsCache.set(cacheKey, { data: enrichedRows, expiresAt: Date.now() + 3000 });
      return enrichedRows;
    } catch (err) {
      console.warn('[auction-db] Falling back to memory store:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  const filteredTeams = store.teams.filter(
    (t) => String(t.tournament_id) === String(targetTournamentId) && t.is_active !== false
  );

  const result = filteredTeams.map((t) => {
    const squad = store.players.filter((p) => p.sold_to_team_id === t.id);
    return enrichTeamFinancials({ ...t, squad, squad_count: squad.length });
  });
  teamsCache.set(cacheKey, { data: result, expiresAt: Date.now() + 3000 });
  return result;
}

export async function getAllTeamsLightweight() {
  if (await hasDbConnection()) {
    try {
      const pool = getPool();
      const res = await pool.query(
        `SELECT id, tournament_id, team_name, team_code, primary_color, owner_name, display_order, remaining_purse, initial_purse, max_squad_size, min_squad_size
         FROM auction_teams
         WHERE is_active = true
         ORDER BY display_order ASC, team_name ASC`
      );
      return res.rows;
    } catch (err) {
      console.warn('[auction-db] DB getAllTeamsLightweight failed, falling back:', err.message);
    }
  }
  const store = initMultiSportMemoryStore();
  return store.teams.filter((t) => t.is_active !== false);
}

export async function createAuctionTeam(data, tournamentId = null) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId || data.tournament_id);
  const initialPurse = Number(data.initial_purse) || 11400;
  const teamCode = String(data.team_code || '').trim().toUpperCase();
  const teamName = String(data.team_name || '').trim();
  const categoryLimits = data.category_limits !== undefined && data.category_limits !== null ? data.category_limits : null;
  const maxBidPerPlayer = data.max_bid_per_player ? Number(data.max_bid_per_player) : null;

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('ALTER TABLE auction_teams ADD COLUMN IF NOT EXISTS category_limits JSONB');
        await client.query('ALTER TABLE auction_teams ADD COLUMN IF NOT EXISTS max_bid_per_player NUMERIC');
        const res = await client.query(
          `INSERT INTO auction_teams (
            tournament_id, team_name, team_code, owner_name, coach_name, logo_url, primary_color,
            initial_purse, remaining_purse, min_squad_size, max_squad_size, category_limits, max_bid_per_player
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $9, $10, $11::jsonb, $12) RETURNING *`,
          [
            targetTournamentId,
            teamName,
            teamCode,
            data.owner_name?.trim() || null,
            data.coach_name?.trim() || null,
            data.logo_url?.trim() || null,
            data.primary_color || '#0d6efd',
            initialPurse,
            Number(data.min_squad_size) || 8,
            Number(data.max_squad_size) || 12,
            categoryLimits ? JSON.stringify(categoryLimits) : null,
            maxBidPerPlayer,
          ]
        );
        invalidateAuctionCaches(targetTournamentId);
        return res.rows[0];
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB insert team failed, using memory store:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  const newTeam = {
    id: `team-${Date.now()}`,
    tournament_id: targetTournamentId,
    team_name: teamName,
    team_code: teamCode,
    owner_name: data.owner_name?.trim() || '',
    coach_name: data.coach_name?.trim() || '',
    logo_url: data.logo_url?.trim() || '',
    primary_color: data.primary_color || '#0d6efd',
    initial_purse: initialPurse,
    remaining_purse: initialPurse,
    min_squad_size: Number(data.min_squad_size) || 8,
    max_squad_size: Number(data.max_squad_size) || 12,
    category_limits: categoryLimits,
    max_bid_per_player: maxBidPerPlayer,
    display_order: store.teams.length + 1,
    is_active: true,
    squad: [],
    squad_count: 0,
  };
  store.teams.push(newTeam);
  invalidateAuctionCaches(targetTournamentId);
  return newTeam;
}

export async function updateAuctionTeam(teamId, data) {
  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('ALTER TABLE auction_teams ADD COLUMN IF NOT EXISTS pool VARCHAR(50)');
        await client.query('ALTER TABLE auction_teams ADD COLUMN IF NOT EXISTS category_limits JSONB');
        await client.query('ALTER TABLE auction_teams ADD COLUMN IF NOT EXISTS max_bid_per_player NUMERIC');

        const catLimitsVal =
          data.category_limits === null
            ? '__CLEAR__'
            : data.category_limits !== undefined
            ? JSON.stringify(data.category_limits)
            : null;

        const maxBidVal =
          data.max_bid_per_player === null || data.max_bid_per_player === ''
            ? '__CLEAR__'
            : data.max_bid_per_player !== undefined
            ? Number(data.max_bid_per_player)
            : null;

        const res = await client.query(
          `UPDATE auction_teams SET
            team_name = COALESCE($2, team_name),
            owner_name = COALESCE($3, owner_name),
            coach_name = COALESCE($4, coach_name),
            initial_purse = COALESCE($5, initial_purse),
            remaining_purse = COALESCE($6, remaining_purse),
            primary_color = COALESCE($7, primary_color),
            pool = CASE WHEN $8::text IS NOT NULL THEN $8::text ELSE pool END,
            category_limits = CASE
              WHEN $9::text = '__CLEAR__' THEN NULL
              WHEN $9::text IS NOT NULL THEN $9::jsonb
              ELSE category_limits
            END,
            max_bid_per_player = CASE
              WHEN $10::text = '__CLEAR__' THEN NULL
              WHEN $10::text IS NOT NULL THEN $10::numeric
              ELSE max_bid_per_player
            END,
            updated_at = NOW()
          WHERE id::text = $1 RETURNING *`,
          [
            String(teamId),
            data.team_name,
            data.owner_name,
            data.coach_name,
            data.initial_purse ? Number(data.initial_purse) : null,
            data.remaining_purse ? Number(data.remaining_purse) : null,
            data.primary_color,
            data.pool !== undefined ? data.pool : null,
            catLimitsVal,
            maxBidVal,
          ]
        );
        invalidateAuctionCaches();
        return res.rows[0];
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB update team failed, using memory store:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  const team = store.teams.find((t) => String(t.id) === String(teamId));
  if (team) {
    if (data.team_name !== undefined) team.team_name = data.team_name;
    if (data.owner_name !== undefined) team.owner_name = data.owner_name;
    if (data.coach_name !== undefined) team.coach_name = data.coach_name;
    if (data.initial_purse !== undefined) team.initial_purse = Number(data.initial_purse);
    if (data.remaining_purse !== undefined) team.remaining_purse = Number(data.remaining_purse);
    if (data.primary_color !== undefined) team.primary_color = data.primary_color;
    if (data.pool !== undefined) team.pool = data.pool;
    if (data.category_limits !== undefined) team.category_limits = data.category_limits;
    if (data.max_bid_per_player !== undefined) team.max_bid_per_player = data.max_bid_per_player ? Number(data.max_bid_per_player) : null;
  }
  invalidateAuctionCaches();
  return team;
}

/**
 * Admin action to set the starting spending limit / budget for a team or all teams.
 * Allows admin to configure how much budget is shown from the start.
 */
export async function setTeamLimit({ tournamentId, teamId = null, limitAmount, resetRemaining = false, targetAll = false }) {
  const limit = Number(limitAmount);
  if (isNaN(limit) || limit <= 0) {
    throw new Error('Limit amount must be a positive number.');
  }

  const targetTournamentId = await resolveTournamentUuid(tournamentId);

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('BEGIN');
        let updatedTeams = [];
        const isAll = Boolean(targetAll || !teamId || teamId === 'ALL');

        await client.query(`
          ALTER TABLE auction_teams 
            ADD COLUMN IF NOT EXISTS initial_base_purse NUMERIC DEFAULT 11400,
            ADD COLUMN IF NOT EXISTS remaining_base_purse NUMERIC DEFAULT 11400,
            ADD COLUMN IF NOT EXISTS initial_extra_purse NUMERIC DEFAULT 13600,
            ADD COLUMN IF NOT EXISTS remaining_extra_purse NUMERIC DEFAULT 13600;
        `);
        const baseLimit = Math.min(limit, DEFAULT_BASE_PURSE);
        const extraLimit = Math.max(0, limit - baseLimit);

        if (isAll) {
          const res = await client.query(
            `UPDATE auction_teams 
             SET initial_purse = $1,
                 remaining_purse = CASE WHEN $2 = true THEN $1 ELSE remaining_purse END,
                 initial_base_purse = $3,
                 remaining_base_purse = CASE WHEN $2 = true THEN $3 ELSE remaining_base_purse END,
                 initial_extra_purse = $4,
                 remaining_extra_purse = CASE WHEN $2 = true THEN $4 ELSE remaining_extra_purse END,
                 updated_at = NOW()
             WHERE (tournament_id::text = $5 OR ($5 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL))
             RETURNING *`,
            [limit, Boolean(resetRemaining), baseLimit, extraLimit, String(targetTournamentId)]
          );
          updatedTeams = res.rows;
        } else {
          const res = await client.query(
            `UPDATE auction_teams 
             SET initial_purse = $1,
                 remaining_purse = CASE WHEN $2 = true THEN $1 ELSE remaining_purse END,
                 initial_base_purse = $3,
                 remaining_base_purse = CASE WHEN $2 = true THEN $3 ELSE remaining_base_purse END,
                 initial_extra_purse = $4,
                 remaining_extra_purse = CASE WHEN $2 = true THEN $4 ELSE remaining_extra_purse END,
                 updated_at = NOW()
             WHERE id::text = $5
             RETURNING *`,
            [limit, Boolean(resetRemaining), baseLimit, extraLimit, String(teamId)]
          );
          updatedTeams = res.rows;
        }

        const teamLabel = isAll ? 'ALL Active Teams' : (updatedTeams[0]?.team_name || 'Selected Team');
        const notif = {
          id: `limit-${Date.now()}`,
          type: 'limit_update',
          limitAmount: limit,
          resetRemaining: Boolean(resetRemaining),
          targetAll: isAll,
          teamName: teamLabel,
          timestamp: new Date().toISOString(),
          message: isAll
            ? `Admin set team spending limit to ₹${limit.toLocaleString('en-IN')} for ALL teams${resetRemaining ? ' (purses reset)' : ''}.`
            : `Admin set team spending limit to ₹${limit.toLocaleString('en-IN')} for ${teamLabel}${resetRemaining ? ' (purse reset)' : ''}.`,
        };

        await client.query(
          `UPDATE auction_state SET
            last_action = $1,
            last_notification = $2::jsonb,
            updated_at = NOW()
          WHERE tournament_id::text = $3 OR ($3 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL)`,
          [notif.message, JSON.stringify(notif), String(targetTournamentId)]
        );

        await client.query('COMMIT');
        invalidateAuctionCaches(targetTournamentId);
        return { success: true, updatedTeams, notification: notif };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB setTeamLimit failed, using memory store:', err.message);
    }
  }

  // Memory store fallback
  const store = initMultiSportMemoryStore();
  const isAll = Boolean(targetAll || !teamId || teamId === 'ALL');
  const baseLimit = Math.min(limit, DEFAULT_BASE_PURSE);
  const extraLimit = Math.max(0, limit - baseLimit);
  const matched = store.teams.filter((t) => {
    if (isAll) return String(t.tournament_id) === String(targetTournamentId);
    return String(t.id) === String(teamId);
  });
  matched.forEach((t) => {
    t.initial_purse = limit;
    t.initial_base_purse = baseLimit;
    t.initial_extra_purse = extraLimit;
    if (resetRemaining) {
      t.remaining_purse = limit;
      t.remaining_base_purse = baseLimit;
      t.remaining_extra_purse = extraLimit;
    }
  });

  const teamLabel = isAll ? 'ALL Active Teams' : (matched[0]?.team_name || 'Selected Team');
  const notif = {
    id: `limit-${Date.now()}`,
    type: 'limit_update',
    limitAmount: limit,
    resetRemaining: Boolean(resetRemaining),
    targetAll: isAll,
    teamName: teamLabel,
    timestamp: new Date().toISOString(),
    message: isAll
      ? `Admin set team spending limit to ₹${limit.toLocaleString('en-IN')} for ALL teams${resetRemaining ? ' (purses reset)' : ''}.`
      : `Admin set team spending limit to ₹${limit.toLocaleString('en-IN')} for ${teamLabel}${resetRemaining ? ' (purse reset)' : ''}.`,
  };

  const state = store.liveStates[String(targetTournamentId)];
  if (state) {
    state.last_action = notif.message;
    state.last_notification = notif;
  }
  invalidateAuctionCaches(targetTournamentId);
  return { success: true, updatedTeams: matched, notification: notif };
}

/**
 * Admin action to grant emergency / unsold bidding funds to a team or all teams.
 * Allows teams to continue bidding when players didn't get bids due to purse constraints.
 */
export async function grantTeamPurse({ tournamentId, teamId, amount, reason = '', targetAll = false }) {
  const grantAmount = Number(amount);
  if (isNaN(grantAmount) || grantAmount <= 0) {
    throw new Error('Grant amount must be a positive number.');
  }

  const targetTournamentId = await resolveTournamentUuid(tournamentId);

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('BEGIN');
        let updatedTeams = [];
        if (targetAll) {
          const res = await client.query(
            `UPDATE auction_teams 
             SET remaining_purse = remaining_purse + $1,
                 initial_purse = initial_purse + $1,
                 remaining_extra_purse = COALESCE(remaining_extra_purse, 13600) + $1,
                 initial_extra_purse = COALESCE(initial_extra_purse, 13600) + $1,
                 updated_at = NOW()
             WHERE (tournament_id::text = $2 OR ($2 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL))
             RETURNING *`,
            [grantAmount, String(targetTournamentId)]
          );
          updatedTeams = res.rows;
        } else {
          if (!teamId) throw new Error('teamId is required when granting funds to a single team.');
          const res = await client.query(
            `UPDATE auction_teams 
             SET remaining_purse = remaining_purse + $1,
                 initial_purse = initial_purse + $1,
                 remaining_extra_purse = COALESCE(remaining_extra_purse, 13600) + $1,
                 initial_extra_purse = COALESCE(initial_extra_purse, 13600) + $1,
                 updated_at = NOW()
             WHERE id::text = $2
             RETURNING *`,
            [grantAmount, String(teamId)]
          );
          updatedTeams = res.rows;
        }

        const teamLabel = targetAll ? 'All Teams' : (updatedTeams[0]?.team_name || 'Selected Team');
        const notif = {
          type: 'purse_grant',
          amount: grantAmount,
          reason: reason || 'Purse grant for unsold player bidding',
          targetAll: Boolean(targetAll),
          teamName: teamLabel,
          teamCode: targetAll ? 'ALL' : (updatedTeams[0]?.team_code || ''),
          timestamp: new Date().toISOString(),
          message: targetAll
            ? `Admin granted ₹${grantAmount.toLocaleString('en-IN')} extra bidding budget to ALL teams (${reason || 'Unsold players round'}).`
            : `Admin granted ₹${grantAmount.toLocaleString('en-IN')} extra bidding budget to ${teamLabel} (${reason || 'Purse assistance'}).`,
        };

        await client.query(
          `UPDATE auction_state SET
            last_action = $1,
            last_notification = $2,
            updated_at = NOW()
          WHERE tournament_id::text = $3`,
          [notif.message, JSON.stringify(notif), String(targetTournamentId)]
        );

        await client.query('COMMIT');
        invalidateAuctionCaches(targetTournamentId);
        return { success: true, updatedTeams, notification: notif };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB grantTeamPurse failed, using memory store:', err.message);
    }
  }

  // Memory store fallback
  const store = initMultiSportMemoryStore();
  const matched = store.teams.filter((t) => {
    if (targetAll) return String(t.tournament_id) === String(targetTournamentId);
    return String(t.id) === String(teamId);
  });
  matched.forEach((t) => {
    t.remaining_purse = (Number(t.remaining_purse) || 0) + grantAmount;
    t.initial_purse = (Number(t.initial_purse) || 0) + grantAmount;
    t.remaining_extra_purse = (Number(t.remaining_extra_purse) || DEFAULT_EXTRA_PURSE) + grantAmount;
    t.initial_extra_purse = (Number(t.initial_extra_purse) || DEFAULT_EXTRA_PURSE) + grantAmount;
  });

  const teamLabel = targetAll ? 'All Teams' : (matched[0]?.team_name || 'Selected Team');
  const notif = {
    type: 'purse_grant',
    amount: grantAmount,
    reason: reason || 'Purse grant for unsold player bidding',
    targetAll: Boolean(targetAll),
    teamName: teamLabel,
    teamCode: targetAll ? 'ALL' : (matched[0]?.team_code || ''),
    timestamp: new Date().toISOString(),
    message: targetAll
      ? `Admin granted ₹${grantAmount.toLocaleString('en-IN')} extra bidding budget to ALL teams (${reason || 'Unsold players round'}).`
      : `Admin granted ₹${grantAmount.toLocaleString('en-IN')} extra bidding budget to ${teamLabel} (${reason || 'Purse assistance'}).`,
  };

  const state = store.liveStates[String(targetTournamentId)];
  if (state) {
    state.last_action = notif.message;
    state.last_notification = notif;
    state.updated_at = new Date().toISOString();
  }

  invalidateAuctionCaches(targetTournamentId);
  return { success: true, updatedTeams: matched, notification: notif };
}

export async function updateTournamentPools(tournamentId, poolAssignments = []) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId);

  // Normalize pool assignments from either object { 'Pool A': ['id1', 'id2'] } or array [{ teamId, pool }]
  let list = [];
  if (Array.isArray(poolAssignments)) {
    list = poolAssignments;
  } else if (poolAssignments && typeof poolAssignments === 'object') {
    list = Object.entries(poolAssignments).flatMap(([poolName, teamIds]) =>
      (Array.isArray(teamIds) ? teamIds : []).map((tId) => ({
        teamId: typeof tId === 'object' ? tId.id : tId,
        pool: poolName,
      }))
    );
  }

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        for (const item of list) {
          if (item && item.teamId) {
            await client.query('UPDATE auction_teams SET pool = $1 WHERE id::text = $2', [
              item.pool || null,
              String(item.teamId),
            ]);
          }
        }
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB updateTournamentPools failed:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  for (const item of list) {
    if (item && item.teamId) {
      const team = store.teams.find((t) => String(t.id) === String(item.teamId));
      if (team) {
        team.pool = item.pool || null;
      }
    }
  }

  invalidateAuctionCaches(targetTournamentId);
  return getAuctionTeams(targetTournamentId);
}

export async function triggerPoolSpin({ tournamentId, teamId, pool, finalRotation, numPools = 2 }) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId);
  const teams = await getAuctionTeams(targetTournamentId);
  const remainingTeams = teams.filter((t) => !t.pool);

  if (remainingTeams.length === 0) {
    throw new Error('All teams are already assigned to pools');
  }

  // Find target winning team
  let winningTeam = null;
  if (teamId) {
    winningTeam = remainingTeams.find((t) => String(t.id) === String(teamId)) || remainingTeams[0];
  } else {
    const randIdx = Math.floor(Math.random() * remainingTeams.length);
    winningTeam = remainingTeams[randIdx];
  }

  // Determine pool format & target pool
  const validNumPools = Math.max(2, Math.min(4, Number(numPools) || 2));
  const poolLetters = ['A', 'B', 'C', 'D'].slice(0, validNumPools);
  const poolNames = poolLetters.map((l) => `Pool ${l}`);
  const drawnCount = teams.filter((t) => t.pool).length;
  const assignedPool = pool || poolNames[drawnCount % poolNames.length];

  // Calculate target rotation if not provided
  let rotation = finalRotation;
  if (!rotation) {
    const n = remainingTeams.length;
    const sliceAngle = 360 / n;
    const winningIndex = remainingTeams.findIndex((t) => String(t.id) === String(winningTeam.id));
    const sliceMid = ((winningIndex >= 0 ? winningIndex : 0) + 0.5) * sliceAngle;
    const targetBaseRotation = (270 - sliceMid + 360) % 360;
    const extraSpins = 7 * 360;
    rotation = targetBaseRotation + extraSpins;
  }

  const spinEvent = {
    eventId: Date.now().toString(),
    teamId: winningTeam.id,
    teamName: winningTeam.team_name,
    teamCode: winningTeam.team_code,
    primaryColor: winningTeam.primary_color || '#0d6efd',
    pool: assignedPool,
    finalRotation: rotation,
    numPools: validNumPools,
    startedAt: Date.now(),
  };

  // Persist to Postgres
  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('UPDATE auction_teams SET pool = $1 WHERE id::text = $2', [
          assignedPool,
          String(winningTeam.id),
        ]);
        await client.query(
          `UPDATE auction_state SET pool_spin_event = $1, pool_num_pools = $2, updated_at = NOW()
           WHERE tournament_id::text = $3 OR ($3 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL)`,
          [JSON.stringify(spinEvent), validNumPools, String(targetTournamentId)]
        );
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB triggerPoolSpin failed:', err.message);
    }
  }

  // Update memory store
  const store = initMultiSportMemoryStore();
  const memTeam = store.teams.find((t) => String(t.id) === String(winningTeam.id));
  if (memTeam) memTeam.pool = assignedPool;
  const memState = getMemoryTournamentState(targetTournamentId);
  memState.pool_spin_event = spinEvent;
  memState.pool_num_pools = validNumPools;
  memState.updated_at = new Date().toISOString();

  invalidateAuctionCaches(targetTournamentId);
  const updatedTeams = await getAuctionTeams(targetTournamentId);
  return { success: true, spinEvent, team: winningTeam, pool: assignedPool, teams: updatedTeams };
}

export async function resetTournamentPools(tournamentId) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId);

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query(
          `UPDATE auction_teams SET pool = NULL
           WHERE tournament_id::text = $1 OR ($1 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL)`,
          [String(targetTournamentId)]
        );
        await client.query(
          `UPDATE auction_state SET pool_spin_event = NULL, updated_at = NOW()
           WHERE tournament_id::text = $1 OR ($1 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL)`,
          [String(targetTournamentId)]
        );
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB resetTournamentPools failed:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  store.teams.forEach((t) => {
    if (String(t.tournament_id) === String(targetTournamentId)) {
      t.pool = null;
    }
  });
  const memState = getMemoryTournamentState(targetTournamentId);
  memState.pool_spin_event = null;
  memState.updated_at = new Date().toISOString();

  invalidateAuctionCaches(targetTournamentId);
  const updatedTeams = await getAuctionTeams(targetTournamentId);
  return { success: true, teams: updatedTeams };
}

export async function setPoolFormat(numPools, tournamentId) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId);
  const validNumPools = Math.max(2, Math.min(4, Number(numPools) || 2));

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query(
          `UPDATE auction_state SET pool_num_pools = $1, updated_at = NOW()
           WHERE tournament_id::text = $2 OR ($2 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL)`,
          [validNumPools, String(targetTournamentId)]
        );
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB setPoolFormat failed:', err.message);
    }
  }

  const memState = getMemoryTournamentState(targetTournamentId);
  memState.pool_num_pools = validNumPools;
  memState.updated_at = new Date().toISOString();

  invalidateAuctionCaches(targetTournamentId);
  return { success: true, numPools: validNumPools };
}

export async function autoDrawTournamentPools(tournamentId, numPools = 2) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId);
  const teams = await getAuctionTeams(targetTournamentId);
  const unassigned = teams.filter((t) => !t.pool);

  const validNumPools = Math.max(2, Math.min(4, Number(numPools) || 2));
  const poolLetters = ['A', 'B', 'C', 'D'].slice(0, validNumPools);
  const poolNames = poolLetters.map((l) => `Pool ${l}`);

  let currentDrawn = teams.filter((t) => t.pool).length;
  const shuffled = [...unassigned].sort(() => Math.random() - 0.5);

  const assignments = [];
  shuffled.forEach((t) => {
    const targetPool = poolNames[currentDrawn % poolNames.length];
    assignments.push({ teamId: t.id, pool: targetPool });
    currentDrawn++;
  });

  return updateTournamentPools(targetTournamentId, assignments);
}


export async function deleteAuctionTeam(teamId) {
  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('UPDATE auction_teams SET is_active = false WHERE id::text = $1', [String(teamId)]);
        invalidateAuctionCaches();
        return { success: true };
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB delete team failed:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  const team = store.teams.find((t) => String(t.id) === String(teamId));
  if (team) team.is_active = false;
  invalidateAuctionCaches();
  return { success: true };
}

// ── PLAYERS API ───────────────────────────────────────────────────────────

export async function getAuctionPlayers(filters = {}, tournamentId = null) {
  const { status, lot, position, category, player_category, sport_id, sportId, playerno, gender } = filters;
  const targetTournamentId = await resolveTournamentUuid(tournamentId || filters.tournament_id);

  if (await hasDbConnection()) {
    try {
      const pool = getPool();
      // Look up tournament sport to isolate players per tournament/sport
      let tournSportId = null;
      const tRes = await pool.query('SELECT sport_id FROM auction_tournaments WHERE id::text = $1', [String(targetTournamentId)]);
      if (tRes.rows[0]) {
        tournSportId = tRes.rows[0].sport_id;
      }

      let query = `
        SELECT p.*, t.team_name as sold_team_name, t.team_code as sold_team_code, t.primary_color as sold_team_color
        FROM auction_players p
        LEFT JOIN auction_teams t ON t.id = p.sold_to_team_id
        WHERE (
          p.tournament_id::text = $1 
          OR ($1 = '${DEFAULT_TOURNAMENT_ID}' AND p.tournament_id IS NULL)
          OR (p.tournament_id IS NULL AND $2::text IS NOT NULL AND LOWER(p.sport_id) = LOWER($2))
        )
      `;
      const params = [String(targetTournamentId), tournSportId];

      if (status) {
        params.push(status);
        query += ` AND p.auction_status = $${params.length}`;
      }
      if (lot) {
        params.push(Number(lot));
        query += ` AND p.lot_number = $${params.length}`;
      }
      if (position) {
        params.push(position);
        query += ` AND p.playing_position = $${params.length}`;
      }
      const cat = category || player_category;
      if (cat) {
        params.push(cat.toLowerCase());
        const catIdx = `$${params.length}`;
        query += ` AND (LOWER(p.player_category) = ${catIdx} OR p.player_category ILIKE '%' || ${catIdx} || '%')`;
      }
      const sp = sport_id || sportId;
      if (sp) {
        params.push(sp.toLowerCase());
        query += ` AND LOWER(p.sport_id) = $${params.length}`;
      }

      if (playerno !== undefined && playerno !== null && playerno !== '') {
        params.push(Number(playerno));
        query += ` AND p.playerno = $${params.length}`;
      }

      if (gender) {
        const normG = normalizeGender(gender);
        params.push(normG);
        query += ` AND LOWER(COALESCE(p.gender, 'male')) = $${params.length}`;
      }
      query += ' ORDER BY p.playerno ASC NULLS LAST, p.bidding_order ASC, p.created_at ASC';

      const res = await pool.query(query, params);
      if (res.rows.length > 0) {
        return res.rows;
      }
      const countCheck = await pool.query('SELECT COUNT(*) as cnt FROM auction_players WHERE tournament_id::text = $1', [String(targetTournamentId)]);
      if (Number(countCheck.rows[0]?.cnt || 0) > 0) {
        return [];
      }
    } catch (err) {
      console.warn('[auction-db] DB get players failed, using memory store:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  return store.players.filter((p) => {
    if (String(p.tournament_id) !== String(targetTournamentId)) return false;
    if (status && p.auction_status !== status) return false;
    if (playerno && p.playerno !== Number(playerno)) return false;
    if (lot && p.lot_number !== Number(lot)) return false;
    if (position && p.playing_position !== position) return false;
    if (gender && normalizeGender(p.gender || 'male') !== normalizeGender(gender)) return false;
    const cat = category || player_category;
    if (cat && !String(p.player_category || '').toLowerCase().includes(cat.toLowerCase())) return false;
    return true;
  });
}

export async function createAuctionPlayer(data, tournamentId = null) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId || data.tournament_id);

  let playerSportId = data.sport_id || null;
  if (!playerSportId && await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        const tRes = await client.query('SELECT sport_id FROM auction_tournaments WHERE id::text = $1', [String(targetTournamentId)]);
        if (tRes.rows[0]) playerSportId = tRes.rows[0].sport_id;
      } finally {
        client.release();
      }
    } catch {
      // ignore
    }
  }
  if (!playerSportId) playerSportId = 'volleyball';

  const rawPlayerNo = data.playerno ?? data.player_number ?? data.chest_number ?? data.no;
  const parsedPlayerNo = (rawPlayerNo !== undefined && rawPlayerNo !== null && String(rawPlayerNo).trim() !== '' && !isNaN(Number(rawPlayerNo)))
    ? Number(rawPlayerNo)
    : null;

  const rawBasePrice = Number(data.base_price);
  const defaultCategoryPrice = getCategoryBasePrice(data.player_category || 'open_category');
  const finalBasePrice = (!isNaN(rawBasePrice) && rawBasePrice > 0) ? rawBasePrice : defaultCategoryPrice;

  const playerData = {
    tournament_id: targetTournamentId,
    sport_id: playerSportId,
    full_name: String(data.full_name || '').trim(),
    playing_position: String(data.playing_position || 'general_player').trim(),
    player_category: String(data.player_category || 'open_category').trim(),
    gender: normalizeGender(data.gender || 'male'),
    height_cm: data.height_cm ? Number(data.height_cm) : null,
    weight_kg: data.weight_kg ? Number(data.weight_kg) : null,
    team_name: String(data.team_name || '').trim() || null,
    district: String(data.district || 'Palghar').trim(),
    lot_number: Number(data.lot_number) || 1,
    player_grade: String(data.player_grade || 'Grade A').trim(),
    base_price: finalBasePrice,
    photo_url: String(data.photo_url || '').trim() || null,
    playerno: parsedPlayerNo,
  };

  if (!playerData.full_name) throw new Error('Player full_name is required');

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('ALTER TABLE auction_players ADD COLUMN IF NOT EXISTS gender VARCHAR(20) DEFAULT \'male\'');
        await client.query('ALTER TABLE auction_players ADD COLUMN IF NOT EXISTS playerno INTEGER');
        const orderRes = await client.query(
          'SELECT COALESCE(MAX(bidding_order), 0) + 1 AS next_order FROM auction_players WHERE tournament_id::text = $1',
          [String(targetTournamentId)]
        );
        const bidding_order = orderRes.rows[0]?.next_order || 1;

        const res = await client.query(
          `INSERT INTO auction_players (
            tournament_id, sport_id, full_name, photo_url, playing_position, player_category,
            gender, height_cm, weight_kg, team_name, district, lot_number,
            player_grade, base_price, bidding_order, auction_status, playerno
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 'queued', $16)
          RETURNING *`,
          [
            targetTournamentId,
            playerData.sport_id,
            playerData.full_name,
            playerData.photo_url,
            playerData.playing_position,
            playerData.player_category,
            playerData.gender,
            playerData.height_cm,
            playerData.weight_kg,
            playerData.team_name,
            playerData.district,
            playerData.lot_number,
            playerData.player_grade,
            playerData.base_price,
            bidding_order,
            playerData.playerno,
          ]
        );
        invalidateAuctionCaches(targetTournamentId);
        return res.rows[0];
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB create player failed, using memory store:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  const tournPlayers = store.players.filter((p) => String(p.tournament_id) === String(targetTournamentId));
  const newPlayer = {
    id: `player-${Date.now()}`,
    ...playerData,
    current_bid: 0,
    sold_price: null,
    sold_to_team_id: null,
    auction_status: 'queued',
    bidding_order: tournPlayers.length + 1,
    bid_count: 0,
    created_at: new Date().toISOString(),
  };
  store.players.push(newPlayer);
  invalidateAuctionCaches(targetTournamentId);
  return newPlayer;
}

export async function updateAuctionPlayer(playerId, data) {
  const rawPlayerNo = data.playerno ?? data.player_number ?? data.chest_number ?? data.no;
  const parsedPlayerNo = (rawPlayerNo !== undefined && rawPlayerNo !== null && String(rawPlayerNo).trim() !== '' && !isNaN(Number(rawPlayerNo)))
    ? Number(rawPlayerNo)
    : null;

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('ALTER TABLE auction_players ADD COLUMN IF NOT EXISTS gender VARCHAR(20) DEFAULT \'male\'');
        await client.query('ALTER TABLE auction_players ADD COLUMN IF NOT EXISTS playerno INTEGER');
        const res = await client.query(
          `UPDATE auction_players SET
            base_price = COALESCE($2, base_price),
            lot_number = COALESCE($3, lot_number),
            player_grade = COALESCE($4, player_grade),
            bidding_order = COALESCE($5, bidding_order),
            photo_url = COALESCE($6, photo_url),
            full_name = COALESCE($7, full_name),
            playing_position = COALESCE($8, playing_position),
            player_category = COALESCE($9, player_category),
            team_name = COALESCE($10, team_name),
            district = COALESCE($11, district),
            height_cm = COALESCE($12, height_cm),
            weight_kg = COALESCE($13, weight_kg),
            sport_id = COALESCE($14, sport_id),
            gender = COALESCE($15, gender),
            playerno = COALESCE($16, playerno)
          WHERE id::text = $1 RETURNING *`,
          [
            String(playerId),
            data.base_price ? Number(data.base_price) : null,
            data.lot_number ? Number(data.lot_number) : null,
            data.player_grade || null,
            data.bidding_order ? Number(data.bidding_order) : null,
            data.photo_url !== undefined ? data.photo_url : null,
            data.full_name || null,
            data.playing_position || null,
            data.player_category || null,
            data.team_name || null,
            data.district || null,
            data.height_cm ? Number(data.height_cm) : null,
            data.weight_kg ? Number(data.weight_kg) : null,
            data.sport_id || null,
            data.gender ? normalizeGender(data.gender) : null,
            parsedPlayerNo,
          ]
        );
        invalidateAuctionCaches();
        return res.rows[0];
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB update player failed, using memory store:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  const player = store.players.find((p) => String(p.id) === String(playerId));
  if (player) {
    if (data.base_price !== undefined) player.base_price = Number(data.base_price);
    if (data.lot_number !== undefined) player.lot_number = Number(data.lot_number);
    if (data.player_grade !== undefined) player.player_grade = data.player_grade;
    if (data.bidding_order !== undefined) player.bidding_order = Number(data.bidding_order);
    if (data.photo_url !== undefined) player.photo_url = data.photo_url;
    if (data.full_name !== undefined) player.full_name = data.full_name;
    if (data.playing_position !== undefined) player.playing_position = data.playing_position;
    if (data.player_category !== undefined) player.player_category = data.player_category;
    if (data.gender !== undefined) player.gender = normalizeGender(data.gender);
    if (data.team_name !== undefined) player.team_name = data.team_name;
    if (data.district !== undefined) player.district = data.district;
    if (data.height_cm !== undefined) player.height_cm = Number(data.height_cm);
    if (data.weight_kg !== undefined) player.weight_kg = Number(data.weight_kg);
    if (data.sport_id !== undefined) player.sport_id = data.sport_id;
    if (parsedPlayerNo !== null) player.playerno = parsedPlayerNo;
  }
  invalidateAuctionCaches();
  return player;
}

export async function deleteAuctionPlayer(playerId) {
  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('DELETE FROM auction_players WHERE id::text = $1', [String(playerId)]);
        invalidateAuctionCaches();
        return { success: true };
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB delete player failed:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  store.players = store.players.filter((p) => String(p.id) !== String(playerId));
  invalidateAuctionCaches();
  return { success: true };
}

// ── IMPORT FROM REGISTRATIONS ─────────────────────────────────────────────

export async function importFromRegistrations(tournamentId = DEFAULT_TOURNAMENT_ID) {
  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        const tableCheck = await client.query(`
          SELECT EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = 'volleyball_registrations'
          ) AS exists
        `);

        if (!tableCheck.rows[0]?.exists) {
          return { importedCount: 0, message: 'volleyball_registrations table not found. Use manual player addition.' };
        }

        await client.query('ALTER TABLE auction_players ADD COLUMN IF NOT EXISTS gender VARCHAR(20) DEFAULT \'male\'');
        const insertRes = await client.query(`
          INSERT INTO auction_players (
            tournament_id, registration_id, full_name, photo_url, playing_position, player_category,
            gender, height_cm, weight_kg, team_name, district, base_price, player_grade, auction_status
          )
          SELECT 
            $1, r.id, r.full_name, r.photo_url, r.playing_position, r.player_category,
            COALESCE(NULLIF(LOWER(r.gender), ''), 'male') as gender,
            r.height_cm, r.weight_kg, r.team_name, r.district,
            CASE 
              WHEN r.player_category = 'icon_player' THEN 5000
              WHEN r.player_category = 'palghar_open' THEN 3000
              ELSE 1500
            END as base_price,
            CASE 
              WHEN r.player_category = 'icon_player' THEN 'Icon'
              WHEN r.player_category = 'palghar_open' THEN 'Grade A'
              ELSE 'Grade B'
            END as player_grade,
            'queued' as auction_status
          FROM volleyball_registrations r
          WHERE r.registration_status = 'approved'
            AND r.id NOT IN (SELECT registration_id FROM auction_players WHERE registration_id IS NOT NULL)
          RETURNING *;
        `, [String(tournamentId)]);
        invalidateAuctionCaches(tournamentId);
        return { importedCount: insertRes.rowCount || 0 };
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB import from registrations failed:', err.message);
      return { importedCount: 0, message: err.message };
    }
  }

  return { importedCount: 0, message: 'Registrations table not available in offline/memory mode.' };
}

// ── LIVE AUCTION ENGINE ───────────────────────────────────────────────────

export async function getLiveAuctionState(tournamentId = null) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId);
  const cacheKey = String(targetTournamentId).toLowerCase();

  const cached = liveStateCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // Fetch teams and tournament in parallel
  const [teams, tournament] = await Promise.all([
    getAuctionTeams(targetTournamentId),
    getTournamentById(targetTournamentId),
  ]);

  let state = null;
  let activePlayer = null;
  let recentBids = [];

  if (await hasDbConnection()) {
    try {
      const pool = getPool();
      // 1. Fetch auction state for this tournament
      let stateRes = await pool.query(
        `SELECT * FROM auction_state WHERE tournament_id::text = $1 OR ($1 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL) LIMIT 1`,
        [String(targetTournamentId)]
      );
      if (stateRes.rows.length === 0) {
        stateRes = await pool.query(`SELECT * FROM auction_state ORDER BY updated_at DESC LIMIT 1`);
      }

      // If table is completely empty, insert a starter row
      if (stateRes.rows.length === 0) {
        try {
          stateRes = await pool.query(`
            INSERT INTO auction_state (tournament_id, current_highest_bid, bid_increment, hammer_stage, is_paused, last_action, updated_at)
            VALUES ($1, 0, 500, 0, false, 'Auction System Ready', NOW())
            RETURNING *
          `, [String(targetTournamentId)]);
        } catch {
          // Ignore conflict
        }
      }

      state = stateRes.rows[0] || null;

      // 2. Fetch active player and recent bids in parallel if state points to one
      if (state?.active_player_id) {
        const [playerRes, bidsRes] = await Promise.all([
          pool.query('SELECT * FROM auction_players WHERE id::text = $1', [String(state.active_player_id)]),
          pool.query(`
            SELECT b.*, t.team_name, t.team_code, t.primary_color
            FROM auction_bids b
            JOIN auction_teams t ON t.id::text = b.team_id::text
            WHERE b.player_id::text = $1
            ORDER BY b.placed_at DESC
            LIMIT 10
          `, [String(state.active_player_id)])
        ]);
        activePlayer = playerRes.rows[0] || null;
        recentBids = bidsRes.rows || [];
      }

        // 3. AUTO-HEAL: If no activePlayer found via state.active_player_id,
        // check if any player is currently flagged with auction_status = 'on_hammer' in DB!
        if (!activePlayer) {
          const onHammerRes = await pool.query(`
            SELECT * FROM auction_players
            WHERE auction_status = 'on_hammer'
              AND (tournament_id::text = $1 OR ($1 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL))
            ORDER BY updated_at DESC, created_at DESC
            LIMIT 1
          `, [String(targetTournamentId)]);

          let hammerPlayer = onHammerRes.rows[0];
          if (!hammerPlayer) {
            const anyHammerRes = await pool.query(`
              SELECT * FROM auction_players
              WHERE auction_status = 'on_hammer'
              ORDER BY created_at DESC
              LIMIT 1
            `);
            hammerPlayer = anyHammerRes.rows[0] || null;
          }

          if (hammerPlayer) {
            activePlayer = hammerPlayer;
            // Auto-heal auction_state so active_player_id is kept in sync
            try {
              let healRes = await pool.query(`
                UPDATE auction_state
                SET active_player_id = $1, updated_at = NOW()
                WHERE tournament_id::text = $2 OR ($2 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL)
              `, [String(activePlayer.id), String(targetTournamentId)]);
              if (healRes.rowCount === 0) {
                await pool.query(`
                  UPDATE auction_state
                  SET active_player_id = $1, updated_at = NOW()
                  WHERE ctid = (SELECT ctid FROM auction_state LIMIT 1)
                `, [String(activePlayer.id)]);
              }
            } catch (healErr) {
              console.warn('[auction-db] Auto-heal auction_state failed:', healErr.message);
            }

            const bidsRes = await pool.query(`
              SELECT b.*, t.team_name, t.team_code, t.primary_color
              FROM auction_bids b
              JOIN auction_teams t ON t.id::text = b.team_id::text
              WHERE b.player_id::text = $1
              ORDER BY b.placed_at DESC
              LIMIT 10
            `, [String(activePlayer.id)]);
            recentBids = bidsRes.rows;
          }
        }
    } catch (err) {
      console.warn('[auction-db] DB get live state failed, using memory store:', err.message);
    }
  }

  if (!state) {
    state = getMemoryTournamentState(targetTournamentId);
  }

  // Fallback to memory store if still no active player
  if (!activePlayer) {
    const store = initMultiSportMemoryStore();
    store.players.forEach((p, idx) => {
      if (!p.photo_url) {
        p.photo_url = DEFAULT_PLAYER_PHOTOS[p.id] || `/images/volleyball/image${(idx % 6) + 4}.jpeg`;
      }
    });
    activePlayer =
      store.players.find((p) => String(p.id) === String(state?.active_player_id)) ||
      store.players.find((p) => String(p.tournament_id) === String(targetTournamentId) && p.auction_status === 'on_hammer') ||
      null;

    if (activePlayer && (!recentBids || recentBids.length === 0)) {
      recentBids = store.bids
        .filter((b) => String(b.player_id) === String(activePlayer.id))
        .slice(-10)
        .reverse();
    }
  }

  if (activePlayer && !activePlayer.photo_url) {
    activePlayer.photo_url = DEFAULT_PLAYER_PHOTOS[activePlayer.id] || '/images/volleyball/image4.jpeg';
  }

  const highestTeam = (teams || []).find((t) => String(t.id) === String(state?.current_highest_team_id)) || null;
  const lastNotification = state?.last_notification || g.__auctionNotifications__[targetTournamentId] || null;
  const history = g.__auctionNotificationHistory__[targetTournamentId] || [];

  if (state) {
    state.stage_view = state.stage_view || 'podium';
    state.pool_num_pools = state.pool_num_pools || 2;
    state.pool_spin_event = state.pool_spin_event || null;
  }

  // Compute tournament official top 10 sold players / bids
  const rawTop10 = (teams || [])
    .flatMap((team) =>
      (team.squad || []).map((player) => ({
        ...player,
        winning_team_name: team.team_name,
        winning_team_code: team.team_code,
        winning_team_color: team.primary_color || '#0d6efd',
        winning_team_owner: team.owner_name,
        winning_team_id: team.id,
      }))
    )
    .filter((p) => p.sold_price && Number(p.sold_price) > 0)
    .sort((a, b) => {
      const priceDiff = Number(b.sold_price) - Number(a.sold_price);
      if (priceDiff !== 0) return priceDiff;
      return Number(b.base_price || 0) - Number(a.base_price || 0);
    })
    .slice(0, 10);

  const top1Price = rawTop10.length > 0 ? Number(rawTop10[0].sold_price || 0) : 0;
  const top10SoldPlayers = rawTop10.map((player, idx) => {
    const rank = idx + 1;
    const soldP = Number(player.sold_price || 0);
    const baseP = Number(player.base_price || 1000);
    const prevP = idx > 0 ? Number(rawTop10[idx - 1].sold_price || 0) : soldP;
    return {
      ...player,
      rank,
      gap_to_top1: top1Price > 0 ? top1Price - soldP : 0,
      gap_to_prev: idx > 0 ? prevP - soldP : 0,
      price_ratio_to_top1: top1Price > 0 ? Math.round((soldP / top1Price) * 100) : 100,
      premium_percent: baseP > 0 ? Math.round(((soldP - baseP) / baseP) * 100) : 0,
    };
  });

  const totalValuation = top10SoldPlayers.reduce((acc, p) => acc + Number(p.sold_price || 0), 0);
  const cutoffPrice = top10SoldPlayers.length >= 10
    ? Number(top10SoldPlayers[9].sold_price || 0)
    : (top10SoldPlayers.length > 0 ? Number(top10SoldPlayers[top10SoldPlayers.length - 1].sold_price || 0) : 0);

  // Active player comparison against top 10 leaderboard
  const currentBid = Number(state?.current_highest_bid || 0);
  let activeComparison = null;
  if (activePlayer && currentBid > 0) {
    let wouldRank = 1;
    for (let i = 0; i < top10SoldPlayers.length; i++) {
      if (currentBid <= Number(top10SoldPlayers[i].sold_price || 0)) {
        wouldRank = i + 2;
      }
    }
    const isNewRecord = top10SoldPlayers.length === 0 || currentBid > top1Price;
    const isInTop10 = wouldRank <= 10;
    const gapToCutoff = currentBid - cutoffPrice;
    activeComparison = {
      currentBid,
      wouldRank: Math.min(wouldRank, 11),
      isNewRecord,
      isInTop10,
      gapToCutoff,
      gapToTop1: top1Price > 0 ? currentBid - top1Price : 0,
    };
  }

  const top10Stats = {
    totalValuation,
    highestSale: top10SoldPlayers[0] || null,
    cutoffPrice,
    totalFilled: top10SoldPlayers.length,
    activeComparison,
  };

  const payload = {
    state,
    tournament,
    youtubeLiveUrl: tournament?.youtube_live_url || '',
    activePlayer,
    highestTeam,
    recentBids,
    top10SoldPlayers,
    top10Stats,
    teams: teams || [],
    lastNotification,
    notificationHistory: history.slice(0, 10),
    serverTime: new Date().toISOString(),
  };

  liveStateCache.set(cacheKey, { data: payload, expiresAt: Date.now() + 800 });
  return payload;
}

export async function setActivePlayer(playerId, tournamentId = null) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId);

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        let playerRes = await client.query('SELECT * FROM auction_players WHERE id::text = $1', [String(playerId)]);
        let player = playerRes.rows[0];

        // Auto-persist memory/starter player if not present in DB
        if (!player) {
          const store = initMultiSportMemoryStore();
          const memP = store.players.find((p) => String(p.id) === String(playerId));
          if (memP) {
            try {
              const insertRes = await client.query(`
                INSERT INTO auction_players (
                  tournament_id, sport_id, full_name, photo_url, playing_position,
                  player_category, height_cm, weight_kg, team_name, district,
                  lot_number, player_grade, base_price, bidding_order, auction_status
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'on_hammer')
                RETURNING *
              `, [
                targetTournamentId,
                memP.sport_id || 'volleyball',
                memP.full_name,
                memP.photo_url || null,
                memP.playing_position || 'general_player',
                memP.player_category || 'open',
                memP.height_cm || null,
                memP.weight_kg || null,
                memP.team_name || null,
                memP.district || 'Palghar',
                memP.lot_number || 1,
                memP.player_grade || 'Grade A',
                memP.base_price || 1000,
                memP.bidding_order || 1,
              ]);
              player = insertRes.rows[0];
            } catch (insErr) {
              console.warn('[auction-db] Auto-inserting memory player into DB failed:', insErr.message);
            }
          }
        }

        if (!player) throw new Error('Player not found');

        const playerTournId = player.tournament_id || targetTournamentId;

        try {
          await client.query('BEGIN');
          await client.query(
            "UPDATE auction_players SET auction_status = 'queued' WHERE auction_status = 'on_hammer' AND id::text != $1",
            [String(player.id)]
          );
          await client.query("UPDATE auction_players SET auction_status = 'on_hammer' WHERE id::text = $1", [String(player.id)]);

          const actionText = `Now on hammer: ${player.full_name} (Base ₹${Number(player.base_price).toLocaleString('en-IN')})`;

          let stateUpdateRes = await client.query(`
            UPDATE auction_state SET
              active_player_id = $1,
              current_highest_bid = 0,
              current_highest_team_id = NULL,
              hammer_stage = 0,
              last_action = $2,
              updated_at = NOW()
            WHERE tournament_id::text = $3 OR ($3 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL)
          `, [String(player.id), actionText, String(playerTournId)]);

          // Fallback if no row matched by tournament_id
          if (stateUpdateRes.rowCount === 0) {
            stateUpdateRes = await client.query(`
              UPDATE auction_state SET
                active_player_id = $1,
                current_highest_bid = 0,
                current_highest_team_id = NULL,
                hammer_stage = 0,
                last_action = $2,
                tournament_id = COALESCE(tournament_id, $3::uuid),
                updated_at = NOW()
              WHERE ctid = (SELECT ctid FROM auction_state LIMIT 1)
            `, [String(player.id), actionText, String(playerTournId)]);
          }

          // Fallback if table was completely empty
          if (stateUpdateRes.rowCount === 0) {
            await client.query(`
              INSERT INTO auction_state (
                tournament_id, active_player_id, current_highest_bid, hammer_stage, last_action, updated_at
              ) VALUES ($1, $2, 0, 0, $3, NOW())
            `, [String(playerTournId), String(player.id), actionText]);
          }

          await client.query('COMMIT');

          // Keep in-memory store in sync as well
          const store = initMultiSportMemoryStore();
          const memP = store.players.find((p) => String(p.id) === String(playerId) || p.full_name === player.full_name);
          if (memP) memP.auction_status = 'on_hammer';
          const memState = getMemoryTournamentState(playerTournId);
          memState.active_player_id = player.id;
          memState.current_highest_bid = 0;
          memState.current_highest_team_id = null;
          memState.hammer_stage = 0;
          memState.last_action = actionText;

          invalidateAuctionCaches(playerTournId || targetTournamentId);
          return { success: true, player };
        } catch (txErr) {
          await client.query('ROLLBACK');
          throw txErr;
        }
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB set active player failed, using memory store:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  const player = store.players.find((p) => String(p.id) === String(playerId));
  if (!player) throw new Error('Player not found');

  const resolvedTournId = player.tournament_id || targetTournamentId;
  const state = getMemoryTournamentState(resolvedTournId);

  store.players.forEach((p) => {
    if (String(p.tournament_id) === String(resolvedTournId) && p.auction_status === 'on_hammer' && String(p.id) !== String(playerId)) {
      p.auction_status = 'queued';
    }
  });

  player.auction_status = 'on_hammer';
  state.active_player_id = player.id;
  state.current_highest_bid = 0;
  state.current_highest_team_id = null;
  state.hammer_stage = 0;
  state.last_action = `Now on hammer: ${player.full_name} (Base ₹${Number(player.base_price).toLocaleString('en-IN')})`;
  state.updated_at = new Date().toISOString();

  invalidateAuctionCaches(resolvedTournId || targetTournamentId);
  return { success: true, player };
}

export async function placeBid({ teamId, bidAmount, tournamentId = null }) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId);
  const liveState = await getLiveAuctionState(targetTournamentId);
  const player = liveState.activePlayer;
  if (!player) throw new Error('No player is currently on the auction podium.');

  const team = liveState.teams.find((t) => String(t.id) === String(teamId));
  if (!team) throw new Error('Invalid team selected.');

  const basePrice = Number(player.base_price) || 1000;
  const currentBid = Number(liveState.state.current_highest_bid) || 0;
  const increment = Number(liveState.state.bid_increment || liveState.tournament?.min_bid_increment || 500);
  const nextMinimum = currentBid === 0 ? basePrice : currentBid + increment;

  const finalBidAmount = bidAmount ? Math.max(Number(bidAmount), nextMinimum) : nextMinimum;

  const remainingPurseNum = Number(String(team.remaining_purse || 0).replace(/[^0-9.-]+/g, '')) || 0;

  const maxSquad = Number(team.max_squad_size) || Number(liveState.tournament?.max_squad_size) || 12;
  const squadCount = Number(team.squad_count) || 0;
  if (squadCount >= maxSquad) {
    throw new Error(`${team.team_name} has already reached the maximum squad limit of ${maxSquad} players.`);
  }

  // --- Two-Tier Budget & Extra Limit Calculation ---
  // Every team has a ₹25,000 Total Purse split into:
  // - ₹11,400 Base Pool (for player base prices)
  // - ₹13,600 Extra Pool (for bidding above base price)
  const playerBasePrice = Number(player.base_price) || getCategoryBasePrice(player.player_category) || 1000;
  const extraCut = Math.max(0, finalBidAmount - playerBasePrice);
  const baseCut = Math.min(finalBidAmount, playerBasePrice);

  const remainingExtraNum = Number(team.remaining_extra_purse !== undefined ? team.remaining_extra_purse : (team.initial_extra_purse || DEFAULT_EXTRA_PURSE));
  const remainingBaseNum = Number(team.remaining_base_purse !== undefined ? team.remaining_base_purse : (team.initial_base_purse || DEFAULT_BASE_PURSE));
  const initialExtraNum = Number(team.initial_extra_purse || DEFAULT_EXTRA_PURSE);

  const isExtraLimitReached = extraCut > remainingExtraNum || remainingExtraNum <= 0;
  const currentExtraSpent = Math.max(0, initialExtraNum - remainingExtraNum);
  const projectedExtraSpent = currentExtraSpent + extraCut;
  const isExtra80Percent = projectedExtraSpent >= (0.8 * initialExtraNum);

  // Hard Stop: Only disable/block when team's total purse money is completely empty!
  if (finalBidAmount > remainingPurseNum) {
    throw new Error(
      `Cannot place bid: Bid of ₹${finalBidAmount.toLocaleString('en-IN')} exceeds ${team.team_name}'s remaining purse of ₹${remainingPurseNum.toLocaleString('en-IN')}. Team purse is empty.`
    );
  }

  let actionText = `Bid: ₹${finalBidAmount.toLocaleString('en-IN')} by ${team.team_code}`;
  let bidNotifMsg = `${team.team_name} raised bid to ₹${finalBidAmount.toLocaleString('en-IN')}`;
  if (isExtraLimitReached) {
    actionText += ` (🛑 ₹13.6k Extra Limit Reached)`;
    bidNotifMsg += ` (🛑 Extra Purchasing Limit Reached — ₹13,600 pool used)`;
  } else if (isExtra80Percent) {
    actionText += ` (⚠️ 80% Extra Pool Used)`;
    bidNotifMsg += ` (⚠️ 80% of ₹13,600 Extra Pool Consumed)`;
  }

  const bidNotification = {
    id: `notif-bid-${Date.now()}`,
    type: 'bid',
    tournamentId: targetTournamentId,
    message: bidNotifMsg,
    playerName: player.full_name,
    teamId: team.id,
    teamName: team.team_name,
    teamCode: team.team_code,
    teamColor: team.primary_color || '#0d6efd',
    price: finalBidAmount,
    formattedPrice: `₹${finalBidAmount.toLocaleString('en-IN')}`,
    isOutOfLimit: isExtraLimitReached,
    isExtraLimitReached,
    isExtra80PercentUsed: isExtra80Percent,
    warningLevel: isExtraLimitReached ? 'exhausted_100' : isExtra80Percent ? 'warning_80' : null,
    extraSpent: projectedExtraSpent,
    remainingExtra: Math.max(0, remainingExtraNum - extraCut),
    initialExtra: initialExtraNum,
    teamRemainingPurse: Math.max(0, remainingPurseNum - finalBidAmount),
    timestamp: new Date().toISOString(),
  };

  g.__auctionNotifications__[targetTournamentId] = bidNotification;

  // --- Category Quota Enforcement ---
  const playerCat = normalizeCategory(player.player_category);
  const effectiveLimits = getEffectiveCategoryLimits(team, liveState.tournament);

  if (effectiveLimits && effectiveLimits[playerCat] !== undefined) {
    const maxAllowed = Number(effectiveLimits[playerCat]);
    if (!isNaN(maxAllowed) && maxAllowed >= 0) {
      const currentCatCount = (team.squad || []).filter(
        (p) => normalizeCategory(p.player_category) === playerCat
      ).length;

      if (currentCatCount >= maxAllowed) {
        const catLabel = formatCategoryLabel(player.player_category);
        throw new Error(
          `Cannot place bid: ${team.team_name} has already reached the maximum limit of ${maxAllowed} player(s) for the "${catLabel}" category (Current: ${currentCatCount}/${maxAllowed}).`
        );
      }
    }
  }

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('BEGIN');
        await client.query(
          `INSERT INTO auction_bids (player_id, team_id, bid_amount) VALUES ($1, $2, $3)`,
          [player.id, team.id, finalBidAmount]
        );
        await client.query(
          `UPDATE auction_players SET current_bid = $1, bid_count = bid_count + 1 WHERE id::text = $2`,
          [finalBidAmount, String(player.id)]
        );
        let stateUpdate = await client.query(
          `UPDATE auction_state SET
            current_highest_bid = $1,
            current_highest_team_id = $2,
            hammer_stage = 0,
            last_action = $3,
            last_notification = $4::jsonb,
            updated_at = NOW()
          WHERE tournament_id::text = $5 OR ($5 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL)`,
          [finalBidAmount, team.id, actionText, JSON.stringify(bidNotification), String(targetTournamentId)]
        );
        if (stateUpdate.rowCount === 0) {
          await client.query(
            `UPDATE auction_state SET
              current_highest_bid = $1,
              current_highest_team_id = $2,
              hammer_stage = 0,
              last_action = $3,
              last_notification = $4::jsonb,
              updated_at = NOW()
            WHERE ctid = (SELECT ctid FROM auction_state LIMIT 1)`,
            [finalBidAmount, team.id, actionText, JSON.stringify(bidNotification)]
          );
        }
        await client.query('COMMIT');
        invalidateAuctionCaches(targetTournamentId);
        return { success: true, bidAmount: finalBidAmount, team };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB bid transaction failed, using memory store:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  const memPlayer = store.players.find((p) => String(p.id) === String(player.id));
  if (memPlayer) {
    memPlayer.current_bid = finalBidAmount;
    memPlayer.bid_count = (memPlayer.bid_count || 0) + 1;
  }

  store.bids.push({
    id: `bid-${Date.now()}`,
    player_id: player.id,
    team_id: team.id,
    bid_amount: finalBidAmount,
    placed_at: new Date().toISOString(),
    team_name: team.team_name,
    team_code: team.team_code,
    primary_color: team.primary_color,
  });

  const state = getMemoryTournamentState(targetTournamentId);
  state.current_highest_bid = finalBidAmount;
  state.current_highest_team_id = team.id;
  state.hammer_stage = 0;
  state.last_action = actionText;
  state.last_notification = bidNotification;
  state.updated_at = new Date().toISOString();

  invalidateAuctionCaches(targetTournamentId);
  return { success: true, bidAmount: finalBidAmount, team };
}

export async function advanceHammer(stage, tournamentId = null) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId);
  const allowed = [0, 1, 2, 3];
  if (!allowed.includes(stage)) throw new Error('Invalid hammer stage');

  let actionText = 'Podium Open';
  if (stage === 1) actionText = 'Going ONCE...';
  if (stage === 2) actionText = 'Going TWICE...';
  if (stage === 3) actionText = 'SOLD!';

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        let hammerUpdate = await client.query(
          `UPDATE auction_state SET hammer_stage = $1, last_action = $2, updated_at = NOW()
           WHERE tournament_id::text = $3 OR ($3 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL)`,
          [stage, actionText, String(targetTournamentId)]
        );
        if (hammerUpdate.rowCount === 0) {
          await client.query(
            `UPDATE auction_state SET hammer_stage = $1, last_action = $2, updated_at = NOW()
             WHERE ctid = (SELECT ctid FROM auction_state LIMIT 1)`,
            [stage, actionText]
          );
        }
        invalidateAuctionCaches(targetTournamentId);
        return { success: true, stage, actionText };
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB hammer stage failed, using memory store:', err.message);
    }
  }

  const state = getMemoryTournamentState(targetTournamentId);
  state.hammer_stage = stage;
  state.last_action = actionText;
  state.updated_at = new Date().toISOString();

  invalidateAuctionCaches(targetTournamentId);
  return { success: true, stage, actionText };
}

export async function setStageView(view, tournamentId = null) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId);
  const allowed = ['podium', 'top10', 'split', 'pools'];
  const stageView = allowed.includes(view) ? view : 'podium';

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query(
          `UPDATE auction_state SET stage_view = $1, updated_at = NOW()
           WHERE tournament_id::text = $2 OR ($2 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL)`,
          [stageView, String(targetTournamentId)]
        );
        invalidateAuctionCaches(targetTournamentId);
        return { success: true, stage_view: stageView };
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB setStageView failed, using memory store:', err.message);
    }
  }

  const state = getMemoryTournamentState(targetTournamentId);
  state.stage_view = stageView;
  state.updated_at = new Date().toISOString();
  invalidateAuctionCaches(targetTournamentId);
  return { success: true, stage_view: stageView };
}

export async function finalizeSale(tournamentId = null) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId);
  const liveState = await getLiveAuctionState(targetTournamentId);
  const player = liveState.activePlayer;
  const team = liveState.highestTeam;
  const winningBid = Number(liveState.state?.current_highest_bid || 0);

  if (!player || !team || winningBid <= 0) {
    throw new Error('Cannot finalize sale without an active player, bidding team, and positive bid.');
  }

  const split = splitPurchaseAmount(winningBid, player);
  const currentTotal = Number(team.remaining_purse !== undefined ? team.remaining_purse : (team.initial_purse || DEFAULT_TOTAL_PURSE));
  const currentBase = Number(team.remaining_base_purse !== undefined ? team.remaining_base_purse : (team.initial_base_purse || DEFAULT_BASE_PURSE));
  const currentExtra = Number(team.remaining_extra_purse !== undefined ? team.remaining_extra_purse : (team.initial_extra_purse || DEFAULT_EXTRA_PURSE));
  const initialExtra = Number(team.initial_extra_purse || DEFAULT_EXTRA_PURSE);

  const remainingPurseAfter = currentTotal - winningBid;
  const remainingBasePurseAfter = Math.max(0, currentBase - split.baseCut);
  const remainingExtraPurseAfter = currentExtra - split.extraCut;
  const extraSpentAfter = Math.max(0, initialExtra - remainingExtraPurseAfter);
  const isExtra80PercentUsed = extraSpentAfter >= (0.8 * initialExtra);
  const isExtraExhausted = remainingExtraPurseAfter <= 0;
  const isOutOfLimit = remainingExtraPurseAfter <= 0 || remainingPurseAfter <= 0;
  const soldMessage = `${player.full_name} sold to ${team.team_name} at ₹${winningBid.toLocaleString('en-IN')} (Base: ₹${split.baseCut.toLocaleString('en-IN')} · Extra: ₹${split.extraCut.toLocaleString('en-IN')}${isExtraExhausted ? ' · Extra Limit Reached' : isExtra80PercentUsed ? ' · 80% Extra Used' : isOutOfLimit ? ' · Limit Reached' : ''})`;

  const soldNotification = {
    id: `notif-${Date.now()}`,
    type: 'sold',
    tournamentId: targetTournamentId,
    message: soldMessage,
    playerName: player.full_name,
    teamId: team.id,
    teamName: team.team_name,
    teamCode: team.team_code,
    teamColor: team.primary_color || '#0d6efd',
    price: winningBid,
    formattedPrice: `₹${winningBid.toLocaleString('en-IN')}`,
    photoUrl: player.photo_url || player.photo || player.image_url || '',
    photo_url: player.photo_url || player.photo || player.image_url || '',
    category: player.player_category || '',
    playingPosition: player.playing_position || '',
    playerGrade: player.player_grade || '',
    lotNumber: player.lot_number || 1,
    basePrice: split.playerBasePrice,
    baseCut: split.baseCut,
    extraCut: split.extraCut,
    isOutOfLimit,
    isExtraLimitReached: isExtraExhausted,
    isExtra80PercentUsed,
    warningLevel: isExtraExhausted ? 'exhausted_100' : isExtra80PercentUsed ? 'warning_80' : null,
    extraSpent: extraSpentAfter,
    extraSpentRatio: initialExtra > 0 ? (extraSpentAfter / initialExtra) : 0,
    teamInitialPurse: Number(team.initial_purse || DEFAULT_TOTAL_PURSE),
    teamRemainingPurse: Math.max(0, remainingPurseAfter),
    teamInitialBasePurse: Number(team.initial_base_purse || DEFAULT_BASE_PURSE),
    teamRemainingBasePurse: Math.max(0, remainingBasePurseAfter),
    teamInitialExtraPurse: initialExtra,
    teamRemainingExtraPurse: remainingExtraPurseAfter,
    timestamp: new Date().toISOString(),
  };

  g.__auctionNotifications__[targetTournamentId] = soldNotification;
  if (!g.__auctionNotificationHistory__[targetTournamentId]) g.__auctionNotificationHistory__[targetTournamentId] = [];
  g.__auctionNotificationHistory__[targetTournamentId].unshift(soldNotification);

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('BEGIN');
        await client.query(`
          ALTER TABLE auction_teams 
            ADD COLUMN IF NOT EXISTS initial_base_purse NUMERIC DEFAULT 11400,
            ADD COLUMN IF NOT EXISTS remaining_base_purse NUMERIC DEFAULT 11400,
            ADD COLUMN IF NOT EXISTS initial_extra_purse NUMERIC DEFAULT 13600,
            ADD COLUMN IF NOT EXISTS remaining_extra_purse NUMERIC DEFAULT 13600;
        `);
        await client.query(
          `UPDATE auction_teams SET 
            remaining_purse = remaining_purse - $1,
            remaining_base_purse = GREATEST(0, COALESCE(remaining_base_purse, 11400) - $2),
            remaining_extra_purse = COALESCE(remaining_extra_purse, 13600) - $3,
            updated_at = NOW() 
          WHERE id::text = $4`,
          [winningBid, split.baseCut, split.extraCut, String(team.id)]
        );
        await client.query(
          `UPDATE auction_players SET 
            auction_status = 'sold',
            sold_price = $1,
            sold_to_team_id = $2,
            auctioned_at = NOW()
          WHERE id::text = $3`,
          [winningBid, team.id, String(player.id)]
        );
        let saleUpdate = await client.query(
          `UPDATE auction_state SET
            active_player_id = NULL,
            current_highest_bid = 0,
            current_highest_team_id = NULL,
            hammer_stage = 0,
            last_action = $1,
            last_notification = $2::jsonb,
            updated_at = NOW()
          WHERE tournament_id::text = $3 OR ($3 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL)`,
          [soldMessage, JSON.stringify(soldNotification), String(targetTournamentId)]
        );
        if (saleUpdate.rowCount === 0) {
          await client.query(
            `UPDATE auction_state SET
              active_player_id = NULL,
              current_highest_bid = 0,
              current_highest_team_id = NULL,
              hammer_stage = 0,
              last_action = $1,
              last_notification = $2::jsonb,
              updated_at = NOW()
            WHERE ctid = (SELECT ctid FROM auction_state LIMIT 1)`,
            [soldMessage, JSON.stringify(soldNotification)]
          );
        }
        await client.query('COMMIT');
        invalidateAuctionCaches(targetTournamentId);
        return { success: true, player, team, winningBid, message: soldMessage, notification: soldNotification };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB finalize sale failed, using memory store:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  const memTeam = store.teams.find((t) => String(t.id) === String(team.id));
  if (memTeam) {
    memTeam.remaining_purse = Math.max(0, (memTeam.remaining_purse ?? DEFAULT_TOTAL_PURSE) - winningBid);
    memTeam.remaining_base_purse = Math.max(0, (memTeam.remaining_base_purse ?? DEFAULT_BASE_PURSE) - split.baseCut);
    memTeam.remaining_extra_purse = (memTeam.remaining_extra_purse ?? DEFAULT_EXTRA_PURSE) - split.extraCut;
  }

  const memPlayer = store.players.find((p) => String(p.id) === String(player.id));
  if (memPlayer) {
    memPlayer.auction_status = 'sold';
    memPlayer.sold_price = winningBid;
    memPlayer.sold_to_team_id = team.id;
    memPlayer.auctioned_at = new Date().toISOString();
  }

  store.history.push({
    type: 'sale',
    tournament_id: targetTournamentId,
    player_id: player.id,
    team_id: team.id,
    amount: winningBid,
    timestamp: new Date().toISOString(),
  });

  const state = getMemoryTournamentState(targetTournamentId);
  state.active_player_id = null;
  state.current_highest_bid = 0;
  state.current_highest_team_id = null;
  state.hammer_stage = 0;
  state.last_action = soldMessage;
  state.last_notification = soldNotification;
  state.updated_at = new Date().toISOString();

  invalidateAuctionCaches(targetTournamentId);
  return { success: true, player, team, winningBid, message: soldMessage, notification: soldNotification };
}

export async function markPlayerUnsold(tournamentId = null) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId);
  const liveState = await getLiveAuctionState(targetTournamentId);
  const player = liveState.activePlayer;
  if (!player) throw new Error('No player is currently on the auction podium.');

  const unsoldMessage = `${player.full_name} remained UNSOLD and moved to the unsold pool.`;

  const unsoldNotification = {
    id: `notif-${Date.now()}`,
    type: 'unsold',
    tournamentId: targetTournamentId,
    message: unsoldMessage,
    playerName: player.full_name,
    photoUrl: player.photo_url || '',
    playingPosition: player.playing_position || '',
    playerGrade: player.player_grade || '',
    basePrice: player.base_price || 1000,
    timestamp: new Date().toISOString(),
  };

  g.__auctionNotifications__[targetTournamentId] = unsoldNotification;
  if (!g.__auctionNotificationHistory__[targetTournamentId]) g.__auctionNotificationHistory__[targetTournamentId] = [];
  g.__auctionNotificationHistory__[targetTournamentId].unshift(unsoldNotification);

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('BEGIN');
        await client.query(
          `UPDATE auction_players SET auction_status = 'unsold', auctioned_at = NOW() WHERE id::text = $1`,
          [String(player.id)]
        );
        let unsoldUpdate = await client.query(
          `UPDATE auction_state SET
            active_player_id = NULL,
            current_highest_bid = 0,
            current_highest_team_id = NULL,
            hammer_stage = 0,
            last_action = $1,
            last_notification = $2::jsonb,
            updated_at = NOW()
          WHERE tournament_id::text = $3 OR ($3 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL)`,
          [unsoldMessage, JSON.stringify(unsoldNotification), String(targetTournamentId)]
        );
        if (unsoldUpdate.rowCount === 0) {
          await client.query(
            `UPDATE auction_state SET
              active_player_id = NULL,
              current_highest_bid = 0,
              current_highest_team_id = NULL,
              hammer_stage = 0,
              last_action = $1,
              last_notification = $2::jsonb,
              updated_at = NOW()
            WHERE ctid = (SELECT ctid FROM auction_state LIMIT 1)`,
            [unsoldMessage, JSON.stringify(unsoldNotification)]
          );
        }
        await client.query('COMMIT');
        invalidateAuctionCaches(targetTournamentId);
        return { success: true, player, message: unsoldMessage, notification: unsoldNotification };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB mark unsold failed, using memory store:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  const memPlayer = store.players.find((p) => String(p.id) === String(player.id));
  if (memPlayer) {
    memPlayer.auction_status = 'unsold';
    memPlayer.auctioned_at = new Date().toISOString();
  }

  const state = getMemoryTournamentState(targetTournamentId);
  state.active_player_id = null;
  state.current_highest_bid = 0;
  state.current_highest_team_id = null;
  state.hammer_stage = 0;
  state.last_action = unsoldMessage;
  state.last_notification = unsoldNotification;
  state.updated_at = new Date().toISOString();

  invalidateAuctionCaches(targetTournamentId);
  return { success: true, player, message: unsoldMessage, notification: unsoldNotification };
}

// ── UNDO ACTIONS (BID REVERT & SALE REVERT) ───────────────────────────────

export async function undoLastBid(tournamentId = null) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId);
  const liveState = await getLiveAuctionState(targetTournamentId);
  const player = liveState.activePlayer;
  const currentBid = Number(liveState.state?.current_highest_bid || 0);

  if (!player || currentBid <= 0) {
    return { success: false, message: 'No active bid on the current player to revert.' };
  }

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('BEGIN');

        // Find the latest bid for this active player
        const latestBidRes = await client.query(`
          SELECT b.*, t.team_name, t.team_code
          FROM auction_bids b
          LEFT JOIN auction_teams t ON t.id = b.team_id
          WHERE b.player_id::text = $1
          ORDER BY b.placed_at DESC, b.id DESC
          LIMIT 1
        `, [String(player.id)]);

        if (latestBidRes.rows.length === 0) {
          await client.query('ROLLBACK');
          return { success: false, message: 'No bid records found for this player in database.' };
        }

        const latestBid = latestBidRes.rows[0];

        // Delete the latest bid
        await client.query(`DELETE FROM auction_bids WHERE id::text = $1`, [String(latestBid.id)]);

        // Find the remaining previous bid
        const prevBidRes = await client.query(`
          SELECT b.*, t.team_name, t.team_code
          FROM auction_bids b
          LEFT JOIN auction_teams t ON t.id = b.team_id
          WHERE b.player_id::text = $1
          ORDER BY b.placed_at DESC, b.id DESC
          LIMIT 1
        `, [String(player.id)]);

        let newBid = 0;
        let newTeamId = null;
        let undoMsg = '';

        if (prevBidRes.rows.length > 0) {
          const prevBid = prevBidRes.rows[0];
          newBid = Number(prevBid.bid_amount);
          newTeamId = prevBid.team_id;
          undoMsg = `Reverted bid of ₹${Number(latestBid.bid_amount).toLocaleString('en-IN')} by ${latestBid.team_code || latestBid.team_name || 'team'}. Restored previous bid: ₹${newBid.toLocaleString('en-IN')} by ${prevBid.team_code || prevBid.team_name || 'team'}.`;
        } else {
          newBid = 0;
          newTeamId = null;
          undoMsg = `Reverted opening bid of ₹${Number(latestBid.bid_amount).toLocaleString('en-IN')} by ${latestBid.team_code || latestBid.team_name || 'team'}. Reset to base price.`;
        }

        const undoNotification = {
          id: `notif-${Date.now()}`,
          type: 'undo',
          tournamentId: targetTournamentId,
          message: undoMsg,
          timestamp: new Date().toISOString(),
        };

        // Update player record (note: auction_players has no updated_at column)
        await client.query(`
          UPDATE auction_players
          SET current_bid = $1, bid_count = GREATEST(0, bid_count - 1)
          WHERE id::text = $2
        `, [newBid, String(player.id)]);

        // Update live state
        let stateUpdate = await client.query(`
          UPDATE auction_state SET
            current_highest_bid = $1,
            current_highest_team_id = $2,
            hammer_stage = 0,
            last_action = $3,
            last_notification = $4::jsonb,
            updated_at = NOW()
          WHERE tournament_id::text = $5 OR ($5 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL)
        `, [newBid, newTeamId, undoMsg, JSON.stringify(undoNotification), String(targetTournamentId)]);

        if (stateUpdate.rowCount === 0) {
          await client.query(`
            UPDATE auction_state SET
              current_highest_bid = $1,
              current_highest_team_id = $2,
              hammer_stage = 0,
              last_action = $3,
              last_notification = $4::jsonb,
              updated_at = NOW()
            WHERE ctid = (SELECT ctid FROM auction_state LIMIT 1)
          `, [newBid, newTeamId, undoMsg, JSON.stringify(undoNotification)]);
        }

        await client.query('COMMIT');

        g.__auctionNotifications__[targetTournamentId] = undoNotification;
        if (!g.__auctionNotificationHistory__[targetTournamentId]) g.__auctionNotificationHistory__[targetTournamentId] = [];
        g.__auctionNotificationHistory__[targetTournamentId].unshift(undoNotification);

        invalidateAuctionCaches(targetTournamentId);
        return { success: true, message: undoMsg, notification: undoNotification, currentBid: newBid };
      } catch (err) {
        await client.query('ROLLBACK');
        console.warn('[auction-db] DB undoLastBid failed:', err.message);
        return { success: false, message: err.message };
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB connection error during undoLastBid:', err.message);
    }
  }

  // Fallback to Memory Store
  const store = initMultiSportMemoryStore();
  let lastBidIndex = -1;
  for (let i = store.bids.length - 1; i >= 0; i--) {
    if (String(store.bids[i].player_id) === String(player.id)) {
      lastBidIndex = i;
      break;
    }
  }

  if (lastBidIndex === -1) {
    return { success: false, message: 'No bids recorded in memory for this player.' };
  }

  const [removedBid] = store.bids.splice(lastBidIndex, 1);

  // Find remaining previous bid
  let prevBid = null;
  for (let i = store.bids.length - 1; i >= 0; i--) {
    if (String(store.bids[i].player_id) === String(player.id)) {
      prevBid = store.bids[i];
      break;
    }
  }

  const memPlayer = store.players.find((p) => String(p.id) === String(player.id));
  const state = getMemoryTournamentState(targetTournamentId);

  let newBid = 0;
  let newTeamId = null;
  let undoMsg = '';

  if (prevBid) {
    newBid = Number(prevBid.bid_amount);
    newTeamId = prevBid.team_id;
    undoMsg = `Reverted bid of ₹${Number(removedBid.bid_amount).toLocaleString('en-IN')} by ${removedBid.team_code || removedBid.team_name || 'team'}. Restored bid: ₹${newBid.toLocaleString('en-IN')} by ${prevBid.team_code || prevBid.team_name || 'team'}.`;
  } else {
    newBid = 0;
    newTeamId = null;
    undoMsg = `Reverted opening bid of ₹${Number(removedBid.bid_amount).toLocaleString('en-IN')} by ${removedBid.team_code || removedBid.team_name || 'team'}. Reset to base price.`;
  }

  if (memPlayer) {
    memPlayer.current_bid = newBid;
    memPlayer.bid_count = Math.max(0, (memPlayer.bid_count || 1) - 1);
  }

  const undoNotification = {
    id: `notif-${Date.now()}`,
    type: 'undo',
    tournamentId: targetTournamentId,
    message: undoMsg,
    timestamp: new Date().toISOString(),
  };

  state.current_highest_bid = newBid;
  state.current_highest_team_id = newTeamId;
  state.hammer_stage = 0;
  state.last_action = undoMsg;
  state.last_notification = undoNotification;
  state.updated_at = new Date().toISOString();

  g.__auctionNotifications__[targetTournamentId] = undoNotification;
  if (!g.__auctionNotificationHistory__[targetTournamentId]) g.__auctionNotificationHistory__[targetTournamentId] = [];
  g.__auctionNotificationHistory__[targetTournamentId].unshift(undoNotification);

  invalidateAuctionCaches(targetTournamentId);
  return { success: true, message: undoMsg, notification: undoNotification, currentBid: newBid };
}

export async function undoLastSale(tournamentId = null) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId);

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        const recentRes = await client.query(`
          SELECT p.*, t.team_name, t.team_code
          FROM auction_players p
          LEFT JOIN auction_teams t ON t.id = p.sold_to_team_id
          WHERE p.auction_status IN ('sold', 'unsold')
            AND (p.tournament_id::text = $1 OR ($1 = '${DEFAULT_TOURNAMENT_ID}' AND p.tournament_id IS NULL))
          ORDER BY COALESCE(p.auctioned_at, p.created_at, NOW()) DESC, p.id DESC
          LIMIT 1
        `, [String(targetTournamentId)]);

        if (recentRes.rows.length === 0) {
          return { success: false, message: 'No recorded sales or outcomes to undo in database.' };
        }

        const lastPlayer = recentRes.rows[0];
        await client.query('BEGIN');

        let undoMsg = '';
        const undoNotification = {
          id: `notif-${Date.now()}`,
          type: 'undo',
          tournamentId: targetTournamentId,
          timestamp: new Date().toISOString(),
        };

        if (lastPlayer.auction_status === 'sold') {
          const soldAmount = Number(lastPlayer.sold_price) || 0;
          const soldTeamId = lastPlayer.sold_to_team_id;

          if (soldTeamId && soldAmount > 0) {
            await client.query(
              `UPDATE auction_teams SET remaining_purse = remaining_purse + $1, updated_at = NOW() WHERE id::text = $2`,
              [soldAmount, String(soldTeamId)]
            );
          }

          await client.query(
            `UPDATE auction_players SET 
              auction_status = 'on_hammer',
              sold_price = NULL,
              sold_to_team_id = NULL,
              auctioned_at = NULL
            WHERE id::text = $1`,
            [String(lastPlayer.id)]
          );

          undoMsg = `Reverted sale of ${lastPlayer.full_name}. Purse ₹${soldAmount.toLocaleString('en-IN')} refunded to ${lastPlayer.team_name || 'team'}. Player restored to hammer podium.`;
          undoNotification.message = undoMsg;

          let stateUpdate = await client.query(
            `UPDATE auction_state SET
              active_player_id = $1,
              current_highest_bid = $2,
              current_highest_team_id = $3,
              hammer_stage = 0,
              last_action = $4,
              last_notification = $5::jsonb,
              updated_at = NOW()
            WHERE tournament_id::text = $6 OR ($6 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL)`,
            [lastPlayer.id, soldAmount, soldTeamId, undoMsg, JSON.stringify(undoNotification), String(targetTournamentId)]
          );

          if (stateUpdate.rowCount === 0) {
            await client.query(
              `UPDATE auction_state SET
                active_player_id = $1,
                current_highest_bid = $2,
                current_highest_team_id = $3,
                hammer_stage = 0,
                last_action = $4,
                last_notification = $5::jsonb,
                updated_at = NOW()
              WHERE ctid = (SELECT ctid FROM auction_state LIMIT 1)`,
              [lastPlayer.id, soldAmount, soldTeamId, undoMsg, JSON.stringify(undoNotification)]
            );
          }
        } else if (lastPlayer.auction_status === 'unsold') {
          await client.query(
            `UPDATE auction_players SET 
              auction_status = 'on_hammer',
              auctioned_at = NULL
            WHERE id::text = $1`,
            [String(lastPlayer.id)]
          );

          undoMsg = `Reverted unsold status of ${lastPlayer.full_name}. Back on hammer podium.`;
          undoNotification.message = undoMsg;

          let stateUpdate = await client.query(
            `UPDATE auction_state SET
              active_player_id = $1,
              current_highest_bid = 0,
              current_highest_team_id = NULL,
              hammer_stage = 0,
              last_action = $2,
              last_notification = $3::jsonb,
              updated_at = NOW()
            WHERE tournament_id::text = $4 OR ($4 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL)`,
            [lastPlayer.id, undoMsg, JSON.stringify(undoNotification), String(targetTournamentId)]
          );

          if (stateUpdate.rowCount === 0) {
            await client.query(
              `UPDATE auction_state SET
                active_player_id = $1,
                current_highest_bid = 0,
                current_highest_team_id = NULL,
                hammer_stage = 0,
                last_action = $2,
                last_notification = $3::jsonb,
                updated_at = NOW()
              WHERE ctid = (SELECT ctid FROM auction_state LIMIT 1)`,
              [lastPlayer.id, undoMsg, JSON.stringify(undoNotification)]
            );
          }
        }

        await client.query('COMMIT');

        g.__auctionNotifications__[targetTournamentId] = undoNotification;
        if (!g.__auctionNotificationHistory__[targetTournamentId]) g.__auctionNotificationHistory__[targetTournamentId] = [];
        g.__auctionNotificationHistory__[targetTournamentId].unshift(undoNotification);

        invalidateAuctionCaches(targetTournamentId);
        return { success: true, message: undoMsg, notification: undoNotification };
      } catch (err) {
        await client.query('ROLLBACK');
        console.warn('[auction-db] DB undoLastSale failed:', err.message);
        return { success: false, message: err.message };
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB connection error during undoLastSale:', err.message);
    }
  }

  // Memory store fallback
  const store = initMultiSportMemoryStore();
  let lastHistoryIndex = -1;
  for (let i = store.history.length - 1; i >= 0; i--) {
    if (String(store.history[i].tournament_id) === String(targetTournamentId)) {
      lastHistoryIndex = i;
      break;
    }
  }

  let playerToRestore = null;
  let teamToRefund = null;
  let refundAmount = 0;
  let wasSold = false;

  if (lastHistoryIndex >= 0) {
    const [lastHistory] = store.history.splice(lastHistoryIndex, 1);
    if (lastHistory.type === 'sale') {
      wasSold = true;
      teamToRefund = store.teams.find((t) => String(t.id) === String(lastHistory.team_id));
      playerToRestore = store.players.find((p) => String(p.id) === String(lastHistory.player_id));
      refundAmount = Number(lastHistory.amount) || 0;
    } else if (lastHistory.type === 'unsold') {
      wasSold = false;
      playerToRestore = store.players.find((p) => String(p.id) === String(lastHistory.player_id));
    }
  }

  if (!playerToRestore) {
    const candidates = store.players
      .filter((p) =>
        (p.auction_status === 'sold' || p.auction_status === 'unsold') &&
        (String(p.tournament_id) === String(targetTournamentId) || !p.tournament_id)
      )
      .sort((a, b) => new Date(b.auctioned_at || 0) - new Date(a.auctioned_at || 0));

    if (candidates.length > 0) {
      playerToRestore = candidates[0];
      if (playerToRestore.auction_status === 'sold') {
        wasSold = true;
        refundAmount = Number(playerToRestore.sold_price) || 0;
        teamToRefund = store.teams.find((t) => String(t.id) === String(playerToRestore.sold_to_team_id));
      } else {
        wasSold = false;
      }
    }
  }

  if (!playerToRestore) {
    return { success: false, message: 'No recorded action or sales to undo for this tournament.' };
  }

  if (wasSold) {
    if (teamToRefund && refundAmount > 0) {
      teamToRefund.remaining_purse = (Number(teamToRefund.remaining_purse) || 0) + refundAmount;
    }
    playerToRestore.auction_status = 'on_hammer';
    playerToRestore.sold_price = null;
    playerToRestore.sold_to_team_id = null;
    playerToRestore.auctioned_at = null;

    const undoMsg = `Reverted sale of ${playerToRestore.full_name || 'player'}. Purse ₹${refundAmount.toLocaleString('en-IN')} refunded to ${teamToRefund?.team_name || 'team'}. Player restored to hammer podium.`;

    const undoNotification = {
      id: `notif-${Date.now()}`,
      type: 'undo',
      tournamentId: targetTournamentId,
      message: undoMsg,
      timestamp: new Date().toISOString(),
    };
    g.__auctionNotifications__[targetTournamentId] = undoNotification;
    if (!g.__auctionNotificationHistory__[targetTournamentId]) g.__auctionNotificationHistory__[targetTournamentId] = [];
    g.__auctionNotificationHistory__[targetTournamentId].unshift(undoNotification);

    const state = getMemoryTournamentState(targetTournamentId);
    state.active_player_id = playerToRestore.id;
    state.current_highest_bid = refundAmount;
    state.current_highest_team_id = teamToRefund?.id || null;
    state.hammer_stage = 0;
    state.last_action = undoMsg;
    state.last_notification = undoNotification;
    state.updated_at = new Date().toISOString();

    invalidateAuctionCaches(targetTournamentId);
    return { success: true, message: undoMsg, notification: undoNotification };
  } else {
    playerToRestore.auction_status = 'on_hammer';
    playerToRestore.auctioned_at = null;

    const undoMsg = `Reverted unsold status of ${playerToRestore.full_name || 'player'}. Restored to hammer podium.`;

    const undoNotification = {
      id: `notif-${Date.now()}`,
      type: 'undo',
      tournamentId: targetTournamentId,
      message: undoMsg,
      timestamp: new Date().toISOString(),
    };
    g.__auctionNotifications__[targetTournamentId] = undoNotification;
    if (!g.__auctionNotificationHistory__[targetTournamentId]) g.__auctionNotificationHistory__[targetTournamentId] = [];
    g.__auctionNotificationHistory__[targetTournamentId].unshift(undoNotification);

    const state = getMemoryTournamentState(targetTournamentId);
    state.active_player_id = playerToRestore.id;
    state.current_highest_bid = 0;
    state.current_highest_team_id = null;
    state.hammer_stage = 0;
    state.last_action = undoMsg;
    state.last_notification = undoNotification;
    state.updated_at = new Date().toISOString();

    invalidateAuctionCaches(targetTournamentId);
    return { success: true, message: undoMsg, notification: undoNotification };
  }
}

export async function undoLastAction(tournamentId = null) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId);
  const liveState = await getLiveAuctionState(targetTournamentId);
  const currentBid = Number(liveState.state?.current_highest_bid) || 0;

  // If there is an active player on the hammer podium with an active bid, revert the bid!
  if (liveState.activePlayer && currentBid > 0) {
    return await undoLastBid(targetTournamentId);
  }

  // Otherwise, revert the most recent sale or unsold outcome
  return await undoLastSale(targetTournamentId);
}

// ── REVERT SALE & STATUS CONTROLS ─────────────────────────────────────────

export async function markSoldPlayerUnsold(playerId) {
  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('BEGIN');
        const pRes = await client.query('SELECT * FROM auction_players WHERE id::text = $1', [String(playerId)]);
        const player = pRes.rows[0];
        if (!player) throw new Error('Player not found');

        const soldAmount = Number(player.sold_price) || 0;
        const soldTeamId = player.sold_to_team_id;

        if (soldTeamId && soldAmount > 0) {
          await client.query(
            'UPDATE auction_teams SET remaining_purse = remaining_purse + $1, updated_at = NOW() WHERE id = $2',
            [soldAmount, soldTeamId]
          );
        }

        const updateRes = await client.query(
          `UPDATE auction_players SET
            auction_status = 'unsold',
            sold_price = NULL,
            sold_to_team_id = NULL,
            auctioned_at = NOW()
          WHERE id::text = $1 RETURNING *`,
          [String(playerId)]
        );
        await client.query('COMMIT');
        invalidateAuctionCaches();
        return { success: true, player: updateRes.rows[0], refundedAmount: soldAmount, refundedTeamId: soldTeamId };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB markSoldPlayerUnsold failed:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  const player = store.players.find((p) => String(p.id) === String(playerId));
  if (!player) throw new Error('Player not found');

  const soldAmount = Number(player.sold_price) || 0;
  const soldTeamId = player.sold_to_team_id;
  if (soldTeamId && soldAmount > 0) {
    const team = store.teams.find((t) => String(t.id) === String(soldTeamId));
    if (team) team.remaining_purse += soldAmount;
  }
  player.auction_status = 'unsold';
  player.sold_price = null;
  player.sold_to_team_id = null;
  player.auctioned_at = new Date().toISOString();
  invalidateAuctionCaches();
  return { success: true, player, refundedAmount: soldAmount, refundedTeamId: soldTeamId };
}

export async function changePlayerStatus(playerId, newStatus, options = {}) {
  const allowed = ['queued', 'unsold', 'on_hammer', 'sold'];
  if (!allowed.includes(newStatus)) throw new Error('Invalid auction status: ' + newStatus);

  if (await hasDbConnection()) {
    try {
      const { getDbClient } = await import('./postgres.js');
      const client = await getDbClient();
      try {
        await client.query('BEGIN');
        const pRes = await client.query('SELECT * FROM auction_players WHERE id::text = $1', [String(playerId)]);
        const player = pRes.rows[0];
        if (!player) throw new Error('Player not found');

        const oldStatus = player.auction_status;
        const oldSoldPrice = Number(player.sold_price) || 0;
        const oldTeamId = player.sold_to_team_id;

        // If player was sold, and changing to non-sold, refund previous team
        if (oldStatus === 'sold' && newStatus !== 'sold' && oldTeamId && oldSoldPrice > 0) {
          await client.query(
            'UPDATE auction_teams SET remaining_purse = remaining_purse + $1, updated_at = NOW() WHERE id = $2',
            [oldSoldPrice, oldTeamId]
          );
        }

        let finalSoldPrice = player.sold_price;
        let finalTeamId = player.sold_to_team_id;

        if (newStatus === 'sold') {
          finalTeamId = options.sold_to_team_id || options.soldToTeamId || oldTeamId;
          const rawPrice = options.sold_price !== undefined ? options.sold_price : options.soldPrice;
          finalSoldPrice = rawPrice !== undefined ? Number(rawPrice) : oldSoldPrice;

          // If was already sold to same team, adjust difference
          if (oldStatus === 'sold' && oldTeamId === finalTeamId) {
            const diff = finalSoldPrice - oldSoldPrice;
            if (diff !== 0) {
              await client.query(
                'UPDATE auction_teams SET remaining_purse = remaining_purse - $1, updated_at = NOW() WHERE id = $2',
                [diff, finalTeamId]
              );
            }
          } else {
            // New team purchase
            if (finalTeamId && finalSoldPrice > 0) {
              await client.query(
                'UPDATE auction_teams SET remaining_purse = remaining_purse - $1, updated_at = NOW() WHERE id = $2',
                [finalSoldPrice, finalTeamId]
              );
            }
          }
        } else {
          finalSoldPrice = null;
          finalTeamId = null;
        }

        const isFinalStatus = newStatus === 'sold' || newStatus === 'unsold';
        const updateRes = await client.query(
          `UPDATE auction_players SET
            auction_status = $2::text,
            sold_price = $3,
            sold_to_team_id = $4,
            auctioned_at = CASE WHEN $5::boolean THEN NOW() ELSE NULL END
          WHERE id::text = $1 RETURNING *`,
          [String(playerId), newStatus, finalSoldPrice, finalTeamId, isFinalStatus]
        );

        // Keep auction_state in sync with player status change
        if (newStatus === 'on_hammer') {
          await client.query(
            "UPDATE auction_players SET auction_status = 'queued' WHERE auction_status = 'on_hammer' AND id::text != $1",
            [String(playerId)]
          );
          let stateUp = await client.query(`
            UPDATE auction_state SET
              active_player_id = $1,
              current_highest_bid = 0,
              current_highest_team_id = NULL,
              hammer_stage = 0,
              last_action = $2,
              updated_at = NOW()
            WHERE tournament_id::text = $3 OR ($3 = '${DEFAULT_TOURNAMENT_ID}' AND tournament_id IS NULL)
          `, [String(playerId), `Now on hammer: ${player.full_name}`, String(player.tournament_id || DEFAULT_TOURNAMENT_ID)]);
          if (stateUp.rowCount === 0) {
            await client.query(`
              UPDATE auction_state SET
                active_player_id = $1,
                current_highest_bid = 0,
                current_highest_team_id = NULL,
                hammer_stage = 0,
                last_action = $2,
                updated_at = NOW()
              WHERE ctid = (SELECT ctid FROM auction_state LIMIT 1)
            `, [String(playerId), `Now on hammer: ${player.full_name}`]);
          }
        } else {
          await client.query(
            `UPDATE auction_state SET active_player_id = NULL, updated_at = NOW() WHERE active_player_id::text = $1`,
            [String(playerId)]
          );
        }

        await client.query('COMMIT');
        invalidateAuctionCaches(player.tournament_id);
        return { success: true, player: updateRes.rows[0] };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn('[auction-db] DB changePlayerStatus failed, using memory store:', err.message);
    }
  }

  const store = initMultiSportMemoryStore();
  const player = store.players.find((p) => String(p.id) === String(playerId));
  if (!player) throw new Error('Player not found');

  const oldStatus = player.auction_status;
  const oldSoldPrice = Number(player.sold_price) || 0;
  const oldTeamId = player.sold_to_team_id;

  if (oldStatus === 'sold' && newStatus !== 'sold' && oldTeamId && oldSoldPrice > 0) {
    const prevTeam = store.teams.find((t) => String(t.id) === String(oldTeamId));
    if (prevTeam) {
      prevTeam.remaining_purse = (Number(prevTeam.remaining_purse) || 0) + oldSoldPrice;
    }
  }

  player.auction_status = newStatus;
  if (newStatus === 'sold') {
    const rawPrice = options.sold_price !== undefined ? options.sold_price : options.soldPrice;
    player.sold_price = rawPrice !== undefined ? Number(rawPrice) : oldSoldPrice;
    player.sold_to_team_id = options.sold_to_team_id || options.soldToTeamId || oldTeamId;
    player.auctioned_at = new Date().toISOString();

    const newTeam = store.teams.find((t) => String(t.id) === String(player.sold_to_team_id));
    if (newTeam && oldTeamId === player.sold_to_team_id) {
      const diff = player.sold_price - oldSoldPrice;
      newTeam.remaining_purse = (Number(newTeam.remaining_purse) || 0) - diff;
    } else if (newTeam) {
      newTeam.remaining_purse = (Number(newTeam.remaining_purse) || 0) - player.sold_price;
    }
  } else {
    player.sold_price = null;
    player.sold_to_team_id = null;
    player.auctioned_at = newStatus === 'unsold' ? new Date().toISOString() : null;
  }

  const tournId = player.tournament_id || DEFAULT_TOURNAMENT_ID;
  const memState = getMemoryTournamentState(tournId);
  if (newStatus === 'on_hammer') {
    store.players.forEach((p) => {
      if (String(p.tournament_id) === String(tournId) && p.auction_status === 'on_hammer' && String(p.id) !== String(playerId)) {
        p.auction_status = 'queued';
      }
    });
    memState.active_player_id = player.id;
    memState.current_highest_bid = 0;
    memState.current_highest_team_id = null;
    memState.hammer_stage = 0;
  } else if (String(memState.active_player_id) === String(playerId)) {
    memState.active_player_id = null;
  }

  invalidateAuctionCaches(tournId);
  return { success: true, player };
}

export async function seedTournamentDefaultTeams(tournamentId) {
  const targetTournamentId = await resolveTournamentUuid(tournamentId);
  const tournament = await getTournamentById(targetTournamentId);
  if (!tournament) throw new Error('Tournament not found');

  const sportId = tournament.sport_id || 'volleyball';
  const defaultPurse = Number(tournament.default_purse) || 100000;
  const minSquad = Number(tournament.min_squad_size) || 8;
  const maxSquad = Number(tournament.max_squad_size) || 12;

  const starterTemplates = {
    football: [
      { name: 'Coastal Strikers FC', code: 'CSF', owner: 'Farooq Merchant', coach: 'Alberto Gomes', color: '#10b981', pool: 'Pool A' },
      { name: 'Sahyadri United FC', code: 'SUN', owner: 'Rohan Deshmukh', coach: 'Ganesh Sawant', color: '#2563eb', pool: 'Pool A' },
      { name: 'Palghar Blue Tigers', code: 'PBT', owner: 'Nitin Meher', coach: 'Sanjay Bhoir', color: '#06b6d4', pool: 'Pool B' },
      { name: 'Tarapur Titans FC', code: 'TTF', owner: 'Vivek Joshi', coach: 'Denzil Dsouza', color: '#ea580c', pool: 'Pool B' },
    ],
    volleyball: [
      { name: 'Palghar Smashers', code: 'PSM', owner: 'Sunil Patil', coach: 'Rajesh Gharat', color: '#f59e0b', pool: 'Pool A' },
      { name: 'Boisar Blasters', code: 'BBL', owner: 'Mahesh Tare', coach: 'Pravin Raut', color: '#06b6d4', pool: 'Pool A' },
      { name: 'Dahanu Spikers', code: 'DSP', owner: 'Ketan Vaze', coach: 'Amol More', color: '#10b981', pool: 'Pool B' },
      { name: 'Manor Aces', code: 'MAC', owner: 'Sachin Jadhav', coach: 'Devendra Koli', color: '#8b5cf6', pool: 'Pool B' },
    ],
    kabaddi: [
      { name: 'Dahanu Dhurandhar', code: 'DDH', owner: 'Baban Patil', coach: 'Shrikant Jadhav', color: '#dc2626', pool: 'Pool A' },
      { name: 'Boisar Bulls', code: 'BBU', owner: 'Ajit Tamore', coach: 'Pandurang Koli', color: '#f59e0b', pool: 'Pool A' },
      { name: 'Palghar Panthers', code: 'PAN', owner: 'Dinesh Chaudhari', coach: 'Ramdas Gharat', color: '#7c3aed', pool: 'Pool B' },
      { name: 'Manor Marathas', code: 'MMR', owner: 'Kashinath Pawar', coach: 'Vilas Mhatre', color: '#ea580c', pool: 'Pool B' },
    ],
    cricket: [
      { name: 'Palghar Super Kings', code: 'PSK', owner: 'Hemant Patil', coach: 'Vinit Indulkar', color: '#eab308', pool: 'Pool A' },
      { name: 'Boisar Royals', code: 'BRO', owner: 'Ashok Shah', coach: 'Pradeep Sundaram', color: '#2563eb', pool: 'Pool A' },
      { name: 'Dahanu Indians', code: 'DIN', owner: 'Chetan Vaze', coach: 'Sagar Naik', color: '#0284c7', pool: 'Pool B' },
    ],
    khokho: [
      { name: 'Palghar Chasers', code: 'PCH', owner: 'Narendra Tandel', coach: 'Santosh Kadam', color: '#8b5cf6', pool: 'Pool A' },
      { name: 'Sahyadri Runners', code: 'SRU', owner: 'Bhushan Patil', coach: 'Umesh More', color: '#10b981', pool: 'Pool B' },
    ],
    badminton: [
      { name: 'Palghar Smash Masters', code: 'PSM', owner: 'Deepak Merchant', coach: 'Arun Gawade', color: '#ec4899', pool: 'Pool A' },
      { name: 'Shuttle Stars Boisar', code: 'SSB', owner: 'Kavita Tare', coach: 'Nitin Sawant', color: '#06b6d4', pool: 'Pool B' },
    ],
  };

  const list = starterTemplates[sportId] || starterTemplates.volleyball;
  const created = [];
  for (const t of list) {
    const newTeam = await createAuctionTeam({
      team_name: t.name,
      team_code: t.code,
      owner_name: t.owner,
      coach_name: t.coach,
      primary_color: t.color,
      initial_purse: defaultPurse,
      min_squad_size: minSquad,
      max_squad_size: maxSquad,
      pool_group: t.pool,
    }, targetTournamentId);
    created.push(newTeam);
  }
  return created;
}
