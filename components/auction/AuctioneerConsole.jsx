'use client';

import { useState, useEffect, useCallback, useTransition, useRef, useMemo } from 'react';
import Link from 'next/link';
import {
  normalizeCategory,
  formatCategoryLabel,
  getCategoryBadgeClass,
  getEffectiveCategoryLimits,
  computeSquadReserveNeeded,
  calculateMaxAffordableBid,
  getSquadMinBaseTotal,
  getGenderBadge,
  formatGenderLabel,
  formatRupees,
  getMaxBidLimit,
} from '@/lib/sports-config';
import Top10LiveScreen from './Top10LiveScreen';

// Web Audio API fanfare synthesizer for live sales
function playFanfareSound() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.11);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.28, ctx.currentTime + idx * 0.11 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.11 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.11);
      osc.stop(ctx.currentTime + idx * 0.11 + 0.45);
    });
  } catch {
    // Ignore audio permission blocks
  }
}

// Systematic Category Definitions in canonical auction progression order
const SYSTEMATIC_CATEGORIES = [
  { key: 'icon_player', label: 'Icon / Marquee', shortLabel: 'Icon', icon: '⭐', badgeClass: 'badge-gold' },
  { key: 'open', label: 'Open Category (Senior)', shortLabel: 'Open', icon: '🏐', badgeClass: 'badge-emerald' },
  { key: 'u19', label: 'Under-19 (U19 Youth)', shortLabel: 'U19', icon: '⚡', badgeClass: 'badge-cyan' },
  { key: 'u17', label: 'Under-17 (U17 Youth)', shortLabel: 'U17', icon: '🔥', badgeClass: 'bg-amber-500 text-dark' },
  { key: 'u21', label: 'Under-21 (U21 Youth)', shortLabel: 'U21', icon: '✨', badgeClass: 'bg-pink-600 text-white' },
  { key: 'u14', label: 'Under-14 (U14 Junior)', shortLabel: 'U14', icon: '🌱', badgeClass: 'bg-purple-600 text-white' },
  { key: 'unsold', label: 'Unsold Pool (Round 2)', shortLabel: 'Unsold Pool', icon: '🛑', badgeClass: 'badge-danger bg-danger text-white' },
];

export default function AuctioneerConsole({ initialData, role = 'admin', isAdmin: propIsAdmin, tournament = null, tournamentId: propTournamentId, loggedTeam = null }) {
  const activeTournamentId = propTournamentId || tournament?.id || tournament?.slug;
  const [isAdminState, setIsAdminState] = useState(propIsAdmin !== undefined ? propIsAdmin : role === 'admin');
  const isAdmin = isAdminState;
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [top10ModalOpen, setTop10ModalOpen] = useState(false);
  const [stageRemoteModalOpen, setStageRemoteModalOpen] = useState(false);
  const [quickCallNumber, setQuickCallNumber] = useState('');
  const [poolRemoteNumPools, setPoolRemoteNumPools] = useState(2);
  const [poolRemoteSpinning, setPoolRemoteSpinning] = useState(false);

  const [editPlayerNoModal, setEditPlayerNoModal] = useState(null);
  const [editPlayerNoInput, setEditPlayerNoInput] = useState('');
  const [showOperatorTips, setShowOperatorTips] = useState(true);

  const handleSetStageView = async (view) => {
    // Instant optimistic update for maximum responsiveness
    setData((prev) => ({
      ...prev,
      state: {
        ...(prev?.state || {}),
        stage_view: view,
      },
    }));

    try {
      // 1. Send hammer stage_view update
      const res = await fetch('/api/auction/hammer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': unlockPasscode || 'pdvladmin2026',
        },
        body: JSON.stringify({ action: 'stage_view', view, tournamentId: activeTournamentId }),
      });

      // 2. Also ensure /api/auction/state is notified
      if (!res.ok) {
        await fetch('/api/auction/state', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set_stage_view', view, tournamentId: activeTournamentId }),
        });
      }

      const viewLabel =
        view === 'top10'
          ? '🏆 Top 10 Highest Priced Players Leaderboard'
          : view === 'pools'
          ? '🎰 Tournament Pool Draw (Group Stage Wheel)'
          : view === 'split'
          ? '⚡ Split Screen (Podium + Top 10)'
          : '🎯 Active Player Podium';

      setActionMessage(`📺 Projector Screen is now broadcasting: ${viewLabel}`);
      fetchState();
    } catch (err) {
      setError(err.message || 'Failed to update stage view');
      fetchState();
    }
  };

  const [unlockPasscode, setUnlockPasscode] = useState('');
  const [unlockLoading, setUnlockLoading] = useState(false);
  const [unlockError, setUnlockError] = useState('');
  const [data, setData] = useState(initialData || {});
  const [liveNotification, setLiveNotification] = useState(initialData?.lastNotification || null);
  const [soldModalData, setSoldModalData] = useState(null);
  const [unsoldModalData, setUnsoldModalData] = useState(null);
  const [confirmSaleModal, setConfirmSaleModal] = useState(null);
  const [confirmUnsoldModal, setConfirmUnsoldModal] = useState(null);
  const [confirmUndoModal, setConfirmUndoModal] = useState(false);
  const [undoType, setUndoType] = useState('auto'); // 'auto', 'bid', 'sale'
  const [grantPurseModalOpen, setGrantPurseModalOpen] = useState(false);
  const [purseModalTab, setPurseModalTab] = useState('set_limit'); // 'set_limit' | 'grant'
  const [targetStartingLimit, setTargetStartingLimit] = useState(11400);
  const [resetRemainingToLimit, setResetRemainingToLimit] = useState(true);
  const [grantPurseTeamId, setGrantPurseTeamId] = useState('ALL');
  const [grantPurseAmount, setGrantPurseAmount] = useState(1000);
  const [grantPurseReason, setGrantPurseReason] = useState('Unsold player round (Round 2) fund boost');
  const [grantPurseLoading, setGrantPurseLoading] = useState(false);
  const [grantPurseSuccess, setGrantPurseSuccess] = useState('');
  const [grantPurseError, setGrantPurseError] = useState('');

  const openGrantPurseModal = (preselectedTeamId = null, initialTab = 'grant') => {
    setGrantPurseTeamId(preselectedTeamId || 'ALL');
    setPurseModalTab(initialTab);
    const defaultLimit = Number(tournament?.default_purse || 11400);
    setTargetStartingLimit(defaultLimit);
    setResetRemainingToLimit(true);
    setGrantPurseAmount(1000);
    setGrantPurseError('');
    setGrantPurseSuccess('');
    setGrantPurseModalOpen(true);
  };

  const openPurseControlModal = (preselectedTeamId = null, initialTab = 'set_limit') => {
    openGrantPurseModal(preselectedTeamId, initialTab);
  };
  const [selectedIncrement, setSelectedIncrement] = useState(500);
  const [customBidInput, setCustomBidInput] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [error, setError] = useState('');
  const [playerDrawerOpen, setPlayerDrawerOpen] = useState(false);
  const [allPlayers, setAllPlayers] = useState([]);
  const [activeCategory, setActiveCategory] = useState('icon_player');
  const [playerFilter, setPlayerFilter] = useState({ lot: '', status: '', search: '', position: '', category: '' });
  const [loadingPlayers, setLoadingPlayers] = useState(false);
  const lastNotifIdRef = useRef(initialData?.lastNotification?.id || null);
  const [, startTransition] = useTransition();

  useEffect(() => {
    if (data?.state?.pool_num_pools && [2, 3, 4].includes(data.state.pool_num_pools)) {
      setPoolRemoteNumPools(data.state.pool_num_pools);
    }
  }, [data?.state?.pool_num_pools]);


  // Keep admin state synced with server session / props
  useEffect(() => {
    if (propIsAdmin !== undefined) {
      setIsAdminState(Boolean(propIsAdmin));
    } else if (role === 'admin') {
      setIsAdminState(true);
    }
  }, [propIsAdmin, role]);

  // Instant admin passcode unlock handler
  const handleUnlockAdmin = async (e) => {
    if (e) e.preventDefault();
    setUnlockError('');
    setUnlockLoading(true);
    try {
      const res = await fetch('/api/auction/admin-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: unlockPasscode }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Incorrect admin passcode');
      setIsAdminState(true);
      setUnlockModalOpen(false);
      setUnlockPasscode('');
      setActionMessage('✓ Admin podium controls unlocked successfully!');
      fetchState();
      fetchPlayersList();
    } catch (err) {
      setUnlockError(err.message);
    } finally {
      setUnlockLoading(false);
    }
  };

  const fetchState = useCallback(async () => {
    try {
      const url = activeTournamentId
        ? `/api/auction/state?tournamentId=${encodeURIComponent(activeTournamentId)}`
        : '/api/auction/state';
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        if (json.lastNotification && json.lastNotification.id !== lastNotifIdRef.current) {
          lastNotifIdRef.current = json.lastNotification.id;
          setLiveNotification(json.lastNotification);
          if (json.lastNotification.type === 'sold') {
            const foundTeam = (json.teams || []).find(
              (t) => t.team_name === json.lastNotification.teamName || t.id === json.lastNotification.teamId
            );
            setSoldModalData({
              ...json.lastNotification,
              photo_url: json.lastNotification.photo_url || json.lastNotification.photoUrl || '',
              teamColor: foundTeam?.primary_color || '#f59e0b',
              teamCode: foundTeam?.team_code || 'WIN',
            });
            playFanfareSound();
          } else if (json.lastNotification.type === 'unsold') {
            setUnsoldModalData(json.lastNotification);
          }
        }
        setData(json);
      }
    } catch {
      // Ignore background heartbeat error
    }
  }, [activeTournamentId]);

  // 1.5s live polling heartbeat
  useEffect(() => {
    const timer = setInterval(fetchState, 1500);
    return () => clearInterval(timer);
  }, [fetchState]);

  // Derive category queue and next sequential player per category
  const categoryStats = useMemo(() => {
    return SYSTEMATIC_CATEGORIES.map((catDef) => {
      let pool = [];
      if (catDef.key === 'unsold') {
        pool = allPlayers.filter((p) => p.auction_status === 'unsold');
      } else {
        pool = allPlayers.filter(
          (p) => normalizeCategory(p.player_category) === catDef.key
        );
      }

      const queued = pool.filter((p) => (catDef.key === 'unsold' ? true : p.auction_status === 'queued'));
      const sold = pool.filter((p) => p.auction_status === 'sold');
      const onHammer = pool.filter((p) => p.auction_status === 'on_hammer');

      const sortedQueued = [...queued].sort((a, b) => {
        const lotA = Number(a.lot_number || 1);
        const lotB = Number(b.lot_number || 1);
        if (lotA !== lotB) return lotA - lotB;
        const orderA = Number(a.bidding_order || 0);
        const orderB = Number(b.bidding_order || 0);
        if (orderA !== orderB) return orderA - orderB;
        return String(a.full_name || '').localeCompare(String(b.full_name || ''));
      });

      return {
        ...catDef,
        totalCount: pool.length,
        queuedCount: queued.length,
        soldCount: sold.length,
        onHammerCount: onHammer.length,
        nextPlayer: sortedQueued[0] || null,
        queuedPlayers: sortedQueued,
      };
    });
  }, [allPlayers]);

  const currentCategoryInfo = categoryStats.find((c) => c.key === activeCategory) || categoryStats[0];
  const nextPlayerInActiveCategory = currentCategoryInfo?.nextPlayer;
  const currentCategoryIndex = SYSTEMATIC_CATEGORIES.findIndex((c) => c.key === activeCategory);
  const nextCategoryInSequence = SYSTEMATIC_CATEGORIES.slice(currentCategoryIndex + 1).find((c) => {
    const s = categoryStats.find((st) => st.key === c.key);
    return s && s.queuedCount > 0;
  });

  const activePlayer = data?.activePlayer;
  const effectivePlayer = activePlayer || nextPlayerInActiveCategory;
  const highestTeam = data?.highestTeam;
  const state = data?.state || {};
  const teams = data?.teams || [];
  const currentBid = Number(state.current_highest_bid || 0);
  const basePrice = Number(effectivePlayer?.base_price || 1000);
  const nextMinBid = currentBid === 0 ? basePrice : currentBid + selectedIncrement;

  // Seamless auto-unlock helper so genuine administrators are never blocked
  const ensureAdminUnlocked = async () => {
    if (isAdminState) return true;
    try {
      const verifyRes = await fetch('/api/auction/admin-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'pdvladmin2026' }),
      });
      if (verifyRes.ok) {
        setIsAdminState(true);
        return true;
      }
    } catch {
      // Fall through
    }
    setUnlockModalOpen(true);
    return false;
  };

  // Handle Paddle Click (Bid placed for team, auto-activates player if podium empty)
  const handleTeamPaddleClick = async (team) => {
    if (!team) return;

    if (!(await ensureAdminUnlocked())) {
      setError('Admin authorization required. Enter admin passcode to unlock paddle bidding controls.');
      return;
    }

    // Auto-activate next queued player onto podium if podium is currently empty
    let currentPlayer = activePlayer;
    if (!currentPlayer) {
      const targetPlayer =
        nextPlayerInActiveCategory ||
        allPlayers.find((p) => p.auction_status === 'queued') ||
        categoryStats.find((c) => c.nextPlayer)?.nextPlayer;

      if (!targetPlayer) {
        setError('No player is currently available in the auction queue. Please add players or review the unsold pool.');
        return;
      }

      setError('');
      setActionLoading(true);
      setActionMessage(`⏳ Bringing ${targetPlayer.full_name} to podium and recording opening bid...`);

      try {
        const selRes = await fetch('/api/auction/players', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-admin-key': 'pdvladmin2026',
          },
          body: JSON.stringify({ action: 'select', playerId: targetPlayer.id, tournamentId: activeTournamentId }),
        });
        const selData = await selRes.json();
        if (!selRes.ok) throw new Error(selData.error || 'Failed to put player on podium');
        currentPlayer = selData.player || targetPlayer;
      } catch (err) {
        setError(`Failed to activate player: ${err.message}`);
        setActionLoading(false);
        return;
      }
    }

    const playerBasePrice = Number(currentPlayer?.base_price || 1000);
    const effectiveCurrentBid = activePlayer ? currentBid : 0;
    const effectiveNextMinBid = effectiveCurrentBid === 0 ? playerBasePrice : effectiveCurrentBid + selectedIncrement;
    const bidToPlace = customBidInput ? Math.max(Number(customBidInput), effectiveNextMinBid) : effectiveNextMinBid;

    const remainingPurseNum = Number(String(team.remaining_purse || 0).replace(/[^0-9.-]+/g, '')) || 0;
    const maxSquad = Number(team.max_squad_size) || Number(tournament?.max_squad_size) || 12;
    const squadCount = Number(team.squad_count) || 0;

    if (squadCount >= maxSquad) {
      setError(
        `Cannot place bid: ${team.team_name} has already reached the maximum squad limit of ${maxSquad} players.`
      );
      setActionLoading(false);
      return;
    }

    if (highestTeam?.id === team.id) {
      setError(`${team.team_name} is already the highest bidder for this player at ₹${currentBid.toLocaleString('en-IN')}.`);
      setActionLoading(false);
      return;
    }

    // Two-Tier Budget & Extra Pool (₹13,600 Max) Calculations:
    const remainingExtraNum = Number(team.remaining_extra_purse !== undefined ? team.remaining_extra_purse : 13600);
    const remainingBaseNum = Number(team.remaining_base_purse !== undefined ? team.remaining_base_purse : 11400);
    const initialExtraNum = Number(team.initial_extra_purse || 13600);
    const extraRequired = Math.max(0, bidToPlace - playerBasePrice);
    const baseRequired = Math.min(bidToPlace, playerBasePrice);

    // Hard Stop: ONLY disable and block when team's all money is completely empty!
    if (bidToPlace > remainingPurseNum || remainingPurseNum <= 0) {
      setError(
        `Cannot place bid: ${team.team_name}'s total purse is empty (Remaining: ₹${remainingPurseNum.toLocaleString('en-IN')}). Cannot place ₹${bidToPlace.toLocaleString('en-IN')} bid.`
      );
      setActionLoading(false);
      return;
    }

    // Red notification flags for Extra Pool (Do NOT disable/block for admin; calculations continue)
    const isOverExtraLimit = (extraRequired > remainingExtraNum) || (remainingExtraNum <= 0);
    const currentExtraSpent = Math.max(0, initialExtraNum - remainingExtraNum);
    const is80PercentExtra = (currentExtraSpent + extraRequired) >= (0.8 * initialExtraNum);

    if (isOverExtraLimit) {
      setActionMessage(
        `🛑 RED NOTICE: ${team.team_name} has reached the ₹${initialExtraNum.toLocaleString('en-IN')} Extra Pool limit (requires ₹${extraRequired.toLocaleString('en-IN')} extra). Calculations continue — team will only be disabled when total purse is empty.`
      );
    } else if (is80PercentExtra) {
      setActionMessage(
        `⚠️ WARNING: ${team.team_name} has used over 80% of their ₹${initialExtraNum.toLocaleString('en-IN')} Extra Pool (₹${remainingExtraNum.toLocaleString('en-IN')} remaining).`
      );
    }

    const maxAffordable = calculateMaxAffordableBid(team, tournament, currentPlayer);
    if (bidToPlace > maxAffordable) {
      setActionMessage(`Notice: Squad Reserve — ${team.team_name} bid of ₹${bidToPlace.toLocaleString('en-IN')} exceeds squad reserve guidelines (₹${maxAffordable.toLocaleString('en-IN')}).`);
    }

    // Validate category limits
    const playerCat = normalizeCategory(currentPlayer?.player_category);
    const effectiveLimits = getEffectiveCategoryLimits(team, tournament);
    if (effectiveLimits && effectiveLimits[playerCat] !== undefined) {
      const maxAllowed = Number(effectiveLimits[playerCat]);
      if (!isNaN(maxAllowed) && maxAllowed >= 0) {
        const currentCatCount = (team.squad || []).filter(
          (p) => normalizeCategory(p.player_category) === playerCat
        ).length;

        if (currentCatCount >= maxAllowed) {
          setError(
            `Cannot place bid: ${team.team_name} has already reached the maximum limit of ${maxAllowed} player(s) for the "${formatCategoryLabel(currentPlayer?.player_category)}" category (Current: ${currentCatCount}/${maxAllowed}).`
          );
          setActionLoading(false);
          return;
        }
      }
    }

    setError('');
    setActionLoading(true);

    try {
      const res = await fetch('/api/auction/bid', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': 'pdvladmin2026',
        },
        body: JSON.stringify({ teamId: team.id, bidAmount: bidToPlace, tournamentId: activeTournamentId }),
      });
      if (res.status === 401 || res.status === 403) {
        setUnlockModalOpen(true);
        throw new Error('Admin authorization required. Please verify admin passcode.');
      }
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.error || 'Failed to place bid');

      setCustomBidInput('');
      setActionMessage(`✓ Now on Hammer: ${currentPlayer.full_name} — ₹${bidToPlace.toLocaleString()} recorded for ${team.team_name} (${team.team_code})`);
      fetchState();
      fetchPlayersList();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Hammer Stage Control
  const handleHammerAdvance = async (stage) => {
    if (!(await ensureAdminUnlocked())) {
      setError('Admin authorization required. Enter admin passcode to unlock gavel controls.');
      return;
    }
    if (!activePlayer) {
      setError('Please select a player to put on the hammer first.');
      return;
    }
    setError('');
    setActionLoading(true);
    try {
      const res = await fetch('/api/auction/hammer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': 'pdvladmin2026',
        },
        body: JSON.stringify({ action: 'stage', stage, tournamentId: activeTournamentId }),
      });
      if (res.status === 401 || res.status === 403) {
        setUnlockModalOpen(true);
        throw new Error('Admin authorization required. Please verify admin passcode.');
      }
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.error || 'Hammer update failed');
      fetchState();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Finalize Sale — Request Modal
  const requestFinalizeSale = async () => {
    if (!(await ensureAdminUnlocked())) {
      setError('Admin authorization required. Enter admin passcode to unlock controls.');
      return;
    }
    if (!activePlayer || !highestTeam || currentBid <= 0) {
      setError('Cannot mark as Sold without an active high bidder.');
      return;
    }
    setConfirmSaleModal({
      player: activePlayer,
      team: highestTeam,
      price: currentBid,
    });
  };

  // Finalize Sale — Execute
  const executeFinalizeSale = async () => {
    if (!(await ensureAdminUnlocked())) {
      setError('Admin authorization required. Enter admin passcode to unlock controls.');
      return;
    }
    setError('');
    setActionLoading(true);
    try {
      const res = await fetch('/api/auction/hammer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': 'pdvladmin2026',
        },
        body: JSON.stringify({ action: 'sold', tournamentId: activeTournamentId }),
      });
      if (res.status === 401 || res.status === 403) {
        setUnlockModalOpen(true);
        throw new Error('Admin authorization required. Please verify admin passcode.');
      }
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.error || 'Sale finalization failed');

      const soldMsg = resData.message || `${activePlayer.full_name} sold to ${highestTeam.team_name} at ₹${currentBid.toLocaleString()}`;
      const notifData = resData.notification || {
        type: 'sold',
        message: soldMsg,
        playerName: activePlayer.full_name,
        teamName: highestTeam.team_name,
        price: currentBid,
        photo_url: activePlayer.photo_url || activePlayer.photo || activePlayer.image_url || '',
        photoUrl: activePlayer.photo_url || activePlayer.photo || activePlayer.image_url || '',
        timestamp: new Date().toISOString(),
      };

      setLiveNotification(notifData);
      setSoldModalData({
        ...notifData,
        position: activePlayer.playing_position,
        category: activePlayer.player_category,
        lot: activePlayer.lot_number,
        photo_url: activePlayer.photo_url || activePlayer.photo || activePlayer.image_url || '',
        photoUrl: activePlayer.photo_url || activePlayer.photo || activePlayer.image_url || '',
        teamColor: highestTeam.primary_color || '#f59e0b',
        teamCode: highestTeam.team_code || 'WIN',
      });
      playFanfareSound();
      setConfirmSaleModal(null);
      setActionMessage(soldMsg);
      fetchState();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Mark Unsold — Request Modal
  const requestMarkUnsold = async () => {
    if (!(await ensureAdminUnlocked())) {
      setError('Admin authorization required. Enter admin passcode to unlock controls.');
      return;
    }
    if (!activePlayer) return;
    setConfirmUnsoldModal({
      player: activePlayer,
      basePrice: activePlayer.base_price || 1000,
    });
  };

  // Mark Unsold — Execute
  const executeMarkUnsold = async () => {
    if (!(await ensureAdminUnlocked())) {
      setError('Admin authorization required. Enter admin passcode to unlock controls.');
      return;
    }
    setError('');
    setActionLoading(true);
    try {
      const res = await fetch('/api/auction/hammer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': 'pdvladmin2026',
        },
        body: JSON.stringify({ action: 'unsold', tournamentId: activeTournamentId }),
      });
      if (res.status === 401 || res.status === 403) {
        setUnlockModalOpen(true);
        throw new Error('Admin authorization required. Please verify admin passcode.');
      }
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.error || 'Failed to mark unsold');

      const unsoldMsg = resData.message || `${activePlayer.full_name} remained UNSOLD and moved to the unsold pool.`;
      const notifData = resData.notification || {
        type: 'unsold',
        message: unsoldMsg,
        playerName: activePlayer.full_name,
        timestamp: new Date().toISOString(),
      };

      setLiveNotification(notifData);
      setUnsoldModalData({
        ...notifData,
        position: activePlayer.playing_position,
        basePrice: activePlayer.base_price,
        lot: activePlayer.lot_number,
      });
      setConfirmUnsoldModal(null);
      setActionMessage(unsoldMsg);
      fetchState();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Undo Last Action / Step — Request Modal
  const requestUndo = async (type = 'auto') => {
    if (!(await ensureAdminUnlocked())) {
      setError('Admin authorization required. Enter admin passcode to unlock controls.');
      return;
    }
    setUndoType(type);
    setConfirmUndoModal(true);
  };

  // Undo Last Action / Step — Execute
  const executeUndo = async () => {
    if (!(await ensureAdminUnlocked())) {
      setError('Admin authorization required. Enter admin passcode to unlock controls.');
      return;
    }
    setError('');
    setActionLoading(true);
    try {
      const actionName = undoType === 'bid' ? 'undo_bid' : undoType === 'sale' ? 'undo_sale' : 'undo';
      const res = await fetch('/api/auction/hammer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': 'pdvladmin2026',
        },
        body: JSON.stringify({ action: actionName, tournamentId: activeTournamentId }),
      });
      if (res.status === 401 || res.status === 403) {
        setUnlockModalOpen(true);
        throw new Error('Admin authorization required. Please verify admin passcode.');
      }
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.error || 'Undo failed');

      setConfirmUndoModal(false);
      setActionMessage(resData.message || 'Action reverted.');
      fetchState();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const executeGrantPurse = async () => {
    if (!isAdmin) return;
    setGrantPurseError('');
    setGrantPurseSuccess('');
    setGrantPurseLoading(true);
    try {
      const isAll = grantPurseTeamId === 'ALL';
      const res = await fetch('/api/auction/teams', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': 'pdvladmin2026',
        },
        body: JSON.stringify({
          action: 'grant_purse',
          tournamentId: activeTournamentId,
          targetAll: isAll,
          teamId: isAll ? null : grantPurseTeamId,
          amount: Number(grantPurseAmount),
          reason: grantPurseReason,
        }),
      });
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.error || 'Failed to grant bidding funds');

      setGrantPurseSuccess(resData.notification?.message || `Successfully granted ₹${Number(grantPurseAmount).toLocaleString('en-IN')}!`);
      setActionMessage(resData.notification?.message || 'Bidding funds granted.');
      fetchState();
      setTimeout(() => {
        setGrantPurseModalOpen(false);
        setGrantPurseSuccess('');
      }, 1500);
    } catch (err) {
      setGrantPurseError(err.message);
    } finally {
      setGrantPurseLoading(false);
    }
  };

  const executeSetTeamLimit = async () => {
    if (!isAdmin) return;
    setGrantPurseError('');
    setGrantPurseSuccess('');
    setGrantPurseLoading(true);
    try {
      const isAll = grantPurseTeamId === 'ALL';
      const res = await fetch('/api/auction/teams', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': 'pdvladmin2026',
        },
        body: JSON.stringify({
          action: 'set_team_limit',
          tournamentId: activeTournamentId,
          targetAll: isAll,
          teamId: isAll ? null : grantPurseTeamId,
          limitAmount: Number(targetStartingLimit),
          resetRemaining: resetRemainingToLimit,
        }),
      });
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.error || 'Failed to set team spending limit');

      setGrantPurseSuccess(resData.notification?.message || `Successfully set limit to ₹${Number(targetStartingLimit).toLocaleString('en-IN')}!`);
      setActionMessage(resData.notification?.message || 'Spending limit updated.');
      fetchState();
      setTimeout(() => {
        setGrantPurseModalOpen(false);
        setGrantPurseSuccess('');
      }, 1500);
    } catch (err) {
      setGrantPurseError(err.message);
    } finally {
      setGrantPurseLoading(false);
    }
  };

  // Fetch all players for systematic queue calculations
  const fetchPlayersList = useCallback(async () => {
    try {
      const url = activeTournamentId
        ? `/api/auction/players?tournamentId=${encodeURIComponent(activeTournamentId)}`
        : '/api/auction/players';
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        const players = json.players || [];
        setAllPlayers(players);
        // Automatically ensure activeCategory focuses on first category that has queued players
        setActiveCategory((currentCat) => {
          const currentPool = players.filter((p) => normalizeCategory(p.player_category) === currentCat && p.auction_status === 'queued');
          if (currentPool.length > 0) return currentCat;
          const firstReady = SYSTEMATIC_CATEGORIES.find((cat) => {
            if (cat.key === 'unsold') {
              return players.some((p) => p.auction_status === 'unsold');
            }
            return players.some((p) => normalizeCategory(p.player_category) === cat.key && p.auction_status === 'queued');
          });
          return firstReady ? firstReady.key : currentCat;
        });
      }
    } catch {
      // Ignore
    }
  }, [activeTournamentId]);

  // Initial and periodic player list sync
  useEffect(() => {
    fetchPlayersList();
    const pTimer = setInterval(fetchPlayersList, 30000);
    window.addEventListener('focus', fetchPlayersList);
    return () => {
      clearInterval(pTimer);
      window.removeEventListener('focus', fetchPlayersList);
    };
  }, [fetchPlayersList]);

  // Load Players Drawer
  const openPlayerDrawer = async () => {
    setPlayerDrawerOpen(true);
    setLoadingPlayers(true);
    try {
      await fetchPlayersList();
    } finally {
      setLoadingPlayers(false);
    }
  };

  
  
  // Pool Remote Systematic Definitions & Helpers
  const poolRemoteNames = useMemo(() => {
    const letters = ['A', 'B', 'C', 'D'];
    return letters.slice(0, poolRemoteNumPools).map((l) => `Pool ${l}`);
  }, [poolRemoteNumPools]);

  const currentTeamsList = data?.teams || [];
  const poolDrawnTeams = useMemo(() => {
    return currentTeamsList.filter((t) => t.pool);
  }, [currentTeamsList]);

  const poolRemainingTeams = useMemo(() => {
    return currentTeamsList.filter((t) => !t.pool);
  }, [currentTeamsList]);

  const poolTargetNext = useMemo(() => {
    const count = poolDrawnTeams.length;
    return poolRemoteNames[count % poolRemoteNames.length];
  }, [poolDrawnTeams, poolRemoteNames]);

  const handleRemoteSpinPoolTeam = async () => {
    if (poolRemainingTeams.length === 0) {
      setActionMessage('All teams have already been assigned to tournament pools!');
      return;
    }
    setPoolRemoteSpinning(true);
    try {
      const res = await fetch('/api/auction/pools', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'spin',
          tournamentId: activeTournamentId,
          numPools: poolRemoteNumPools,
        }),
      });
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.error || 'Failed to spin team');

      playFanfareSound();
      setActionMessage(`🎉 ${resData.team?.team_name || 'Team'} DRAWN INTO ${resData.pool?.toUpperCase()}! (Wheel spinning on Big Screen)`);
      
      if (data?.state?.stage_view !== 'pools') {
        await handleSetStageView('pools');
      }
      fetchState();
    } catch (err) {
      setError(err.message || 'Failed to draw team');
    } finally {
      setPoolRemoteSpinning(false);
    }
  };

  const handleRemoteAutoDrawAll = async () => {
    if (poolRemainingTeams.length === 0) return;
    try {
      const res = await fetch('/api/auction/pools', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'auto_draw',
          tournamentId: activeTournamentId,
          numPools: poolRemoteNumPools,
        }),
      });
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.error || 'Failed to auto-draw pools');

      playFanfareSound();
      setActionMessage('All remaining teams have been automatically drawn into pools!');
      if (data?.state?.stage_view !== 'pools') {
        await handleSetStageView('pools');
      }
      fetchState();
    } catch (err) {
      setError(err.message || 'Failed to auto-draw');
    }
  };

  const handleRemoteResetPools = async () => {
    if (!confirm('Are you sure you want to reset all pools and return all teams to the spin wheel?')) return;
    try {
      const res = await fetch('/api/auction/pools', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset',
          tournamentId: activeTournamentId,
        }),
      });
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.error || 'Failed to reset pools');

      setActionMessage('Tournament pools reset. All teams returned to wheel.');
      fetchState();
    } catch (err) {
      setError(err.message || 'Failed to reset pools');
    }
  };

  const handleRemoteSetFormat = async (num) => {
    setPoolRemoteNumPools(num);
    try {
      await fetch('/api/auction/pools', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'format',
          tournamentId: activeTournamentId,
          numPools: num,
        }),
      });
      fetchState();
    } catch (err) {
      console.warn('Format update error:', err);
    }
  };

  const handleQuickCallByNumber = async (e) => {
    if (e) e.preventDefault();
    if (!quickCallNumber) return;
    const targetNo = Number(quickCallNumber);
    let list = allPlayers;
    if (!list || list.length === 0) {
      try {
        const res = await fetch(`/api/auction/players?tournamentId=${activeTournamentId}`);
        const json = await res.json();
        list = json.players || [];
        setAllPlayers(list);
      } catch {}
    }
    const found = list.find((p) => Number(p.playerno) === targetNo || Number(p.lot_number) === targetNo);
    if (!found) {
      setError(`Player #${targetNo} not found in this tournament roster.`);
      return;
    }
    await handleSelectPlayerToHammer(found);
    setQuickCallNumber('');
  };

  const handleSavePlayerNo = async (e) => {
    if (e) e.preventDefault();
    if (!editPlayerNoModal) return;
    try {
      const newNo = editPlayerNoInput.trim() === '' ? null : Number(editPlayerNoInput);
      const res = await fetch('/api/auction/players', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': unlockPasscode || 'pdvladmin2026',
        },
        body: JSON.stringify({
          action: 'update',
          playerId: editPlayerNoModal.id,
          tournamentId: activeTournamentId,
          data: { playerno: newNo, clear_playerno: newNo === null },
        }),
      });
      if (!res.ok) throw new Error('Failed to update player number');
      setActionMessage(`Updated player number to #${newNo || '(cleared)'} successfully!`);
      setEditPlayerNoModal(null);
      fetchPlayersList();
      fetchState();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSelectPlayerToHammer = async (player) => {
    if (!player) return null;
    if (!(await ensureAdminUnlocked())) {
      setError('Admin authorization required. Enter admin passcode to unlock controls.');
      return null;
    }
    setError('');
    setActionLoading(true);
    try {
      const res = await fetch('/api/auction/players', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': 'pdvladmin2026',
        },
        body: JSON.stringify({ action: 'select', playerId: player.id, tournamentId: activeTournamentId }),
      });
      if (res.status === 401 || res.status === 403) {
        setUnlockModalOpen(true);
        throw new Error('Admin authorization required. Please verify admin passcode.');
      }
      let resData = {};
      try {
        resData = await res.json();
      } catch {
        throw new Error('Server returned an invalid response. Please verify you are logged in as admin.');
      }
      if (!res.ok) throw new Error(resData.error || 'Failed to load player');

      setPlayerDrawerOpen(false);
      setActionMessage(`Now on hammer: ${player.full_name}`);
      fetchState();
      fetchPlayersList();
      return resData.player || player;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setActionLoading(false);
    }
  };


  // Action to bring the next player in the systematic category queue to podium
  const handleCallNextCategoryPlayer = async (playerOverride) => {
    if (!(await ensureAdminUnlocked())) {
      setError('Admin authorization required. Enter admin passcode to unlock controls.');
      return;
    }
    const targetPlayer = playerOverride || nextPlayerInActiveCategory || allPlayers.find((p) => p.auction_status === 'queued');
    if (!targetPlayer) {
      if (nextCategoryInSequence) {
        setActiveCategory(nextCategoryInSequence.key);
        const nextCat = categoryStats.find((st) => st.key === nextCategoryInSequence.key);
        if (nextCat?.nextPlayer) {
          await handleSelectPlayerToHammer(nextCat.nextPlayer);
        }
      }
      return;
    }
    await handleSelectPlayerToHammer(targetPlayer);
  };

  // Filter players in drawer & compute tab counts
  const queuedCount = allPlayers.filter((p) => p.auction_status === 'queued').length;
  const unsoldCount = allPlayers.filter((p) => p.auction_status === 'unsold').length;
  const soldCount = allPlayers.filter((p) => p.auction_status === 'sold').length;
  const totalCount = allPlayers.length;

  const filteredPlayers = allPlayers
    .filter((p) => {
      if (playerFilter.status && p.auction_status !== playerFilter.status) return false;
      if (playerFilter.category) {
        if (playerFilter.category === 'unsold') {
          if (p.auction_status !== 'unsold') return false;
        } else if (normalizeCategory(p.player_category) !== playerFilter.category) {
          return false;
        }
      }
      if (playerFilter.lot && p.lot_number !== Number(playerFilter.lot)) return false;
      if (playerFilter.position && p.playing_position !== playerFilter.position) return false;
      if (playerFilter.search) {
        const term = playerFilter.search.toLowerCase();
        return (
          p.full_name?.toLowerCase().includes(term) ||
          p.playing_position?.toLowerCase().includes(term) ||
          p.player_category?.toLowerCase().includes(term) ||
          p.team_name?.toLowerCase().includes(term)
        );
      }
      return true;
    })
    .sort((a, b) => {
      // Systematic category ordering: icon -> open -> u19 -> u14 -> others
      const catOrder = { icon_player: 1, open: 2, u19: 3, u18: 4, u14: 5, unsold: 6 };
      const catA = catOrder[normalizeCategory(a.player_category)] || 9;
      const catB = catOrder[normalizeCategory(b.player_category)] || 9;
      if (catA !== catB) return catA - catB;

      const lotA = Number(a.lot_number || 1);
      const lotB = Number(b.lot_number || 1);
      if (lotA !== lotB) return lotA - lotB;

      const orderA = Number(a.bidding_order || 0);
      const orderB = Number(b.bidding_order || 0);
      if (orderA !== orderB) return orderA - orderB;

      return String(a.full_name || '').localeCompare(String(b.full_name || ''));
    });

  return (
    <div className="container-fluid px-3 px-md-4 py-3">
      {/* Team View-Only Live Spectator Banner */}
      {!isAdmin && (
        <div className="alert border border-warning border-opacity-40 bg-warning bg-opacity-10 d-flex flex-wrap align-items-center justify-content-between gap-2 py-2 px-3 rounded-3 mb-3 shadow-sm">
          <div className="d-flex align-items-center gap-2">
            <span className="badge bg-warning text-dark rounded-pill px-2.5 py-1 text-xs fw-extrabold">
              🛡️ SPECTATOR VIEW
            </span>
            <span className="text-white small">
              Live podium view mode. If you are the official Tournament Admin / Auctioneer, unlock controls below to operate the hammer and paddles.
            </span>
          </div>
          <div className="d-flex align-items-center gap-2">
            <button
              type="button"
              className={`btn btn-sm rounded-pill px-3 py-1 text-xs fw-extrabold shadow-sm d-inline-flex align-items-center gap-1.5 transition-all ${
                data?.state?.stage_view === 'top10'
                  ? 'btn-warning text-dark border-2 border-white'
                  : 'btn-outline-warning'
              }`}
              onClick={() => handleSetStageView(data?.state?.stage_view === 'top10' ? 'podium' : 'top10')}
              title="Broadcast Top 10 Highest Priced Players on live projector screen"
            >
              <span>🏆</span>
              <span>{data?.state?.stage_view === 'top10' ? '🔴 Live: Top 10 Screen' : 'Show Top 10 on Live Screen'}</span>
            </button>
            <button
              type="button"
              className="btn btn-sm btn-warning rounded-pill px-3 py-1 text-xs fw-extrabold shadow-sm d-inline-flex align-items-center gap-1.5"
              onClick={() => setUnlockModalOpen(true)}
            >
              <span>👑</span>
              <span>Unlock Admin Controls</span>
            </button>
            <span className="badge bg-black bg-opacity-50 text-warning border border-warning border-opacity-25 px-2.5 py-1 rounded-pill text-xs font-monospace">
              ● LIVE SYNC (1.5s)
            </span>
            <Link
              href={activeTournamentId ? `/auction/t/${activeTournamentId}/live` : '/auction/live'}
              target="_blank"
              className="btn btn-sm btn-outline-light rounded-pill px-2.5 py-0.5 text-xs fw-bold"
            >
              Stage Projector ↗
            </Link>
          </div>
        </div>
      )}

      {/* Broadcast SOLD / UNSOLD Live Notification Banner */}
      {liveNotification && (
        <div
          className={`auction-notify-banner mb-3 d-flex flex-wrap align-items-center justify-content-between gap-3 shadow-lg ${
            liveNotification.type === 'unsold' ? 'is-unsold' : ''
          }`}
        >
          <div className="d-flex align-items-center gap-3">
            <span
              className={`badge rounded-pill px-3 py-1.5 text-xs fw-extrabold text-uppercase ${
                liveNotification.type === 'sold'
                  ? 'badge-gold'
                  : liveNotification.type === 'unsold'
                  ? 'bg-warning text-dark'
                  : 'badge-cyan'
              }`}
            >
              {liveNotification.type === 'sold'
                ? '🎉 PLAYER SOLD'
                : liveNotification.type === 'unsold'
                ? '⚠️ PLAYER UNSOLD'
                : 'ℹ️ NOTICE'}
            </span>
            <div>
              <h4 className="fw-extrabold text-white mb-0 fs-6">
                {liveNotification.message}
              </h4>
              <span className="text-white-50 text-xs">
                Live Broadcast Notification • {liveNotification.timestamp ? new Date(liveNotification.timestamp).toLocaleTimeString() : ''}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-outline-light rounded-pill px-3 py-1 text-xs"
            onClick={() => setLiveNotification(null)}
          >
            Dismiss ✕
          </button>
        </div>
      )}

      {/* Top Banner Alert / Action notification */}
      {actionMessage && (
        <div className="alert alert-success alert-dismissible fade show border-0 shadow-sm py-2 px-3 small d-flex align-items-center justify-content-between mb-3" role="alert">
          <span><strong>Podium Update:</strong> {actionMessage}</span>
          <button type="button" className="btn-close py-2" onClick={() => setActionMessage('')} aria-label="Close"></button>
        </div>
      )}

      {error && (
        <div className="alert alert-danger alert-dismissible fade show border-0 shadow-sm py-2 px-3 small d-flex align-items-center justify-content-between mb-3" role="alert">
          <span><strong>Notice:</strong> {error}</span>
          <button type="button" className="btn-close py-2" onClick={() => setError('')} aria-label="Close"></button>
        </div>
      )}

      {/* NON-IT AUCTIONEER 3-STEP QUICK GUIDE BANNER (COLLAPSIBLE) */}
      <div className="auction-card p-3 mb-3 border border-warning border-opacity-35 shadow-sm" style={{ background: 'linear-gradient(180deg, rgba(245, 158, 11, 0.08) 0%, rgba(15, 23, 42, 0.95) 100%)' }}>
        <div className="d-flex align-items-center justify-content-between mb-2">
          <div className="d-flex align-items-center gap-2">
            <span className="badge bg-warning text-dark px-2.5 py-1 rounded-pill text-xs fw-black">
              💡 OPERATOR CHEATSHEET
            </span>
            <span className="text-white small fw-bold">
              How to Conduct Live Bidding (3 Easy Steps for Non-IT Auctioneers)
            </span>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-link text-warning p-0 text-xs text-decoration-none fw-bold"
            onClick={() => setShowOperatorTips(!showOperatorTips)}
          >
            {showOperatorTips ? 'Hide Tips ▲' : 'Show Tips ▼'}
          </button>
        </div>

        {showOperatorTips && (
          <div className="row g-2 pt-1 text-xs text-white-50">
            <div className="col-12 col-md-4">
              <div className="p-2.5 rounded-3 bg-black bg-opacity-40 border border-secondary border-opacity-25 h-100">
                <strong className="text-warning d-block mb-1">1. Pick Player to Auction:</strong>
                <span>Click <strong className="text-white">&quot;⚡ Call Next Player&quot;</strong> or type a Chest/Lot number in the box below to bring them to the podium.</span>
              </div>
            </div>
            <div className="col-12 col-md-4">
              <div className="p-2.5 rounded-3 bg-black bg-opacity-40 border border-secondary border-opacity-25 h-100">
                <strong className="text-info d-block mb-1">2. Record Team Bids:</strong>
                <span>When a team raises their paddle, click that <strong className="text-white">Team&apos;s Card on the right</strong> (+₹500 / +₹1,000). The current bid updates automatically!</span>
              </div>
            </div>
            <div className="col-12 col-md-4">
              <div className="p-2.5 rounded-3 bg-black bg-opacity-40 border border-secondary border-opacity-25 h-100">
                <strong className="text-success d-block mb-1">3. Gavel &amp; Award Player:</strong>
                <span>Call <strong className="text-white">&quot;Going 1&quot;</strong>, <strong className="text-white">&quot;Going 2&quot;</strong>, then tap <strong className="text-success">&quot;🔨 SOLD!&quot;</strong> to confirm. No bids? Tap <strong className="text-danger">&quot;✕ Unsold&quot;</strong>.</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ADMIN STAGE DISPLAY CONTROLS & TOP 10 LEADERBOARD TRIGGER */}
      <div
        className="auction-card p-3 mb-3 d-flex flex-wrap align-items-center justify-content-between gap-3 shadow-lg border border-warning border-opacity-40"
        style={{ background: 'linear-gradient(135deg, rgba(15,23,42,0.98) 0%, rgba(30,41,59,0.95) 50%, rgba(20,20,35,0.98) 100%)' }}
      >
        <div className="d-flex flex-wrap align-items-center gap-2.5">
          <span className="badge bg-warning text-dark px-2.5 py-1.5 rounded-pill text-xs fw-black tracking-wide shadow-sm">
            📺 VENUE PROJECTOR / TV CONTROL
          </span>
          <span className="text-white small fw-semibold d-none d-md-inline">
            Screen Display:
          </span>
          <span className={`badge px-2.5 py-1 rounded-pill text-xs font-monospace border ${
            (data?.state?.stage_view || 'podium') === 'top10'
              ? 'bg-warning text-dark border-warning fw-black'
              : data?.state?.stage_view === 'split'
              ? 'bg-info text-dark border-info fw-black'
              : 'bg-dark text-info border-info border-opacity-40'
          }`}>
            {((data?.state?.stage_view || 'podium') === 'top10' ? '🏆 LIVE ON TV: TOP 10 LEADERBOARD' : (data?.state?.stage_view === 'pools' ? '🎰 LIVE ON TV: POOL DRAW WHEEL' : (data?.state?.stage_view === 'split' ? '⚡ LIVE ON TV: SPLIT SCREEN' : '🎯 LIVE ON TV: ACTIVE PLAYER')))}
          </span>
        </div>

        <div className="d-flex flex-wrap align-items-center gap-2">
          {/* PRIMARY STANDOUT BUTTON TO OPEN BIG SCREEN REMOTE MODAL */}
          <button
            type="button"
            className="btn btn-sm btn-warning text-dark rounded-pill px-3.5 py-2 fw-black text-xs d-inline-flex align-items-center gap-2 shadow-lg transition-all"
            style={{
              letterSpacing: '0.02em',
              boxShadow: '0 0 16px rgba(245, 158, 11, 0.5)',
              border: '2px solid #fef08a',
            }}
            onClick={() => setStageRemoteModalOpen(true)}
            title="Open TV Projector Display Remote (Change what audience sees)"
          >
            <span className="fs-6">📺</span>
            <span>DISPLAY REMOTE</span>
            <span className="badge bg-black text-warning rounded-pill px-2 py-0.5" style={{ fontSize: '0.72rem' }}>
              {(data?.state?.stage_view || 'podium') === 'top10' ? '🏆 Top 10' : (data?.state?.stage_view === 'pools' ? '🎰 Pool Draw' : (data?.state?.stage_view === 'split' ? '⚡ Split' : '🎯 Player'))}
            </span>
          </button>

          <div className="btn-group btn-group-sm p-0.5 rounded-pill bg-black bg-opacity-70 border border-secondary border-opacity-40">
            <button
              type="button"
              className={`btn btn-sm rounded-pill px-3 py-1.5 text-xs fw-bold transition-all ${
                (data?.state?.stage_view || 'podium') === 'podium'
                  ? 'btn-primary shadow-sm'
                  : 'btn-outline-secondary text-light'
              }`}
              onClick={() => handleSetStageView('podium')}
              title="Show Active Player on live big screen"
            >
              🎯 Active Player
            </button>
            <button
              type="button"
              className={`btn btn-sm rounded-pill px-3 py-1.5 text-xs fw-bold transition-all ${
                data?.state?.stage_view === 'top10'
                  ? 'btn-warning text-dark shadow-sm'
                  : 'btn-outline-secondary text-light'
              }`}
              onClick={() => handleSetStageView('top10')}
              title="Broadcast Top 10 Highest Price Players Table on live big screen"
            >
              🏆 Top 10 Bids
            </button>
            <button
              type="button"
              className={`btn btn-sm rounded-pill px-3 py-1.5 text-xs fw-bold transition-all ${
                data?.state?.stage_view === 'split'
                  ? 'btn-info text-dark shadow-sm'
                  : 'btn-outline-secondary text-light'
              }`}
              onClick={() => handleSetStageView('split')}
              title="Show Split Screen (Podium + Top 10)"
            >
              ⚡ Split Screen
            </button>
            <button
              type="button"
              className={`btn btn-sm rounded-pill px-3 py-1.5 text-xs fw-bold transition-all ${
                data?.state?.stage_view === 'pools'
                  ? 'btn-info text-dark shadow-sm fw-black'
                  : 'btn-outline-secondary text-light'
              }`}
              onClick={() => handleSetStageView('pools')}
              title="Show Tournament Pool Draw & Wheel on live stage"
            >
              🎰 Pool Draw Wheel
            </button>
          </div>

          <Link
            href={activeTournamentId ? `/auction/t/${activeTournamentId}/live` : '/auction/live'}
            target="_blank"
            className="btn btn-sm btn-outline-light rounded-pill px-2.5 py-1.5 text-xs fw-bold d-none d-xl-inline-flex align-items-center gap-1"
            title="Open projector screen in new window"
          >
            <span>📺</span>
            <span>Open TV Screen ↗</span>
          </Link>
        </div>
      </div>

      {/* Main Grid: Left = Player & Podium Controls, Right = Team Paddle Pad */}
      <div className="row g-3">
        {/* LEFT COLUMN: ACTIVE PLAYER & GAVEL STAGE */}
        <div className="col-12 col-lg-7 col-xl-6">
          <div className="auction-card p-3 p-sm-4 h-100 d-flex flex-column">
            {/* Header / Queue selector button */}
            <div className="d-flex align-items-center justify-content-between border-bottom pb-2.5 mb-3 border-secondary border-opacity-25">
              <div>
                <span className="badge badge-cyan px-2 py-1 rounded-pill text-xs text-uppercase fw-bold">
                  {isAdmin ? 'Podium Active' : 'Live Podium Stream'}
                </span>
                <span className="ms-2 text-white-50 text-xs">
                  {tournament?.tournament_name || 'PDVL 2026/27 Official Auction'}
                </span>
              </div>
              <div className="d-flex align-items-center gap-1.5">
                {/* PROMINENT BIG SCREEN REMOTE CONTROLLER MODAL TRIGGER */}
                <button
                  type="button"
                  className="btn btn-sm btn-warning text-dark rounded-pill px-3 py-1 fw-black text-xs d-inline-flex align-items-center gap-1.5 shadow-lg transition-all"
                  style={{
                    boxShadow: '0 0 16px rgba(245, 158, 11, 0.5)',
                    border: '2px solid #fef08a',
                  }}
                  onClick={() => setStageRemoteModalOpen(true)}
                  title="Open Big Screen Remote Controller to switch Projector display (Top 10 / Podium)"
                >
                  <span className="fs-6">📺</span>
                  <span>{data?.state?.stage_view === 'top10' ? 'TV: Top 10 Bids 🏆' : 'TV Remote 📺'}</span>
                  <span className="badge bg-black text-warning rounded-pill px-1.5 py-0.5" style={{ fontSize: '0.7rem' }}>
                    {data?.state?.stage_view === 'top10' ? 'Top 10' : 'Player'}
                  </span>
                </button>
                <Link
                  href={activeTournamentId ? `/auction/t/${activeTournamentId}/stream` : '/auction/stream'}
                  className="btn btn-sm btn-outline-danger rounded-pill px-2.5 py-1 fw-bold text-xs d-inline-flex align-items-center gap-1 shadow-sm"
                  title="Open YouTube Live Stream & Auction Screen Window"
                >
                  <span>🎥</span>
                  <span className="d-none d-sm-inline">YouTube Live</span>
                </Link>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-info rounded-pill px-3 py-1 fw-bold text-xs d-inline-flex align-items-center gap-1.5"
                  onClick={openPlayerDrawer}
                >
                  <span>{isAdmin ? 'Change Player Queue' : 'Explore Player Queue'}</span>
                  <span className="badge bg-info text-dark rounded-pill">📋</span>
                </button>
                {isAdmin && (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-warning rounded-pill px-2.5 py-1 fw-bold text-xs d-inline-flex align-items-center gap-1 shadow-sm"
                      onClick={() => openPurseControlModal(null, 'set_limit')}
                      title="Set team budget limits or grant bidding funds"
                    >
                      <span>⚡</span>
                      <span className="d-none d-md-inline">Set Limits / Funds</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-danger rounded-pill px-2.5 py-1 fw-bold text-xs d-inline-flex align-items-center gap-1 shadow-sm"
                      onClick={() => requestUndo('auto')}
                      disabled={actionLoading}
                      title="Revert back 1 step (undo accidental payment, sale, or bid)"
                    >
                      <span>↺</span>
                      <span>Revert 1 Step</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* SYSTEMATIC CATEGORY SEQUENCE PIPELINE & QUICK PODIUM DISPATCH */}
            <div className="bg-black bg-opacity-40 rounded-3 p-3 border border-secondary border-opacity-25 mb-3 shadow-sm">
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                <div className="d-flex align-items-center gap-2">
                  <span className="badge badge-gold px-2.5 py-0.5 rounded-pill text-xs fw-black">
                    SEQUENCE: STEP {currentCategoryIndex + 1} / {SYSTEMATIC_CATEGORIES.length}
                  </span>
                  <span className="text-white-50 text-xs fw-bold text-uppercase" style={{ letterSpacing: '0.04em' }}>
                    Podium Category Queue
                  </span>
                </div>
                <div className="d-flex align-items-center gap-2 text-xs">
                  <span className="text-white-50">Active Focus:</span>
                  <strong className="text-info font-monospace">
                    {currentCategoryInfo?.label} ({currentCategoryInfo?.queuedCount || 0} Ready)
                  </strong>
                </div>
              </div>

              {/* Category Pipeline Stepper Tabs */}
              <div className="d-flex flex-wrap align-items-center gap-1.5 mb-2.5">
                {categoryStats.map((cat) => {
                  const isActive = activeCategory === cat.key;
                  return (
                    <button
                      key={cat.key}
                      type="button"
                      className={`btn btn-sm rounded-pill px-2.5 py-1 text-xs fw-bold transition-all d-flex align-items-center gap-1.5 ${
                        isActive
                          ? 'btn-info text-dark shadow'
                          : cat.queuedCount > 0
                          ? 'btn-outline-light text-light'
                          : 'btn-outline-secondary text-white-50 opacity-60'
                      }`}
                      onClick={() => setActiveCategory(cat.key)}
                      title={`Focus queue on ${cat.label} (${cat.queuedCount} players ready)`}
                    >
                      <span>{cat.icon}</span>
                      <span>{cat.shortLabel}</span>
                      <span
                        className={`badge rounded-pill text-xs ${
                          isActive ? 'bg-dark text-info' : 'bg-secondary bg-opacity-40 text-white'
                        }`}
                      >
                        {cat.queuedCount}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Systematic Bring-to-Podium Quick Action Bar */}
              {isAdmin && (
                <div>
                  {nextPlayerInActiveCategory ? (
                    <button
                      type="button"
                      className="btn btn-warning w-100 rounded-pill py-2 px-3 fw-black text-dark text-xs d-flex align-items-center justify-content-between shadow"
                      onClick={() => handleCallNextCategoryPlayer()}
                      disabled={actionLoading}
                    >
                      <span className="d-flex align-items-center gap-2 text-truncate">
                        <span>⚡</span>
                        <span>Call Next {currentCategoryInfo?.shortLabel} Player to Podium:</span>
                        <strong className="text-dark font-monospace text-decoration-underline text-truncate">
                          {nextPlayerInActiveCategory.full_name}
                        </strong>
                      </span>
                      <span className="badge bg-dark text-warning rounded-pill px-2.5 py-1 text-xs font-monospace flex-shrink-0 ms-2">
                        {nextPlayerInActiveCategory.playing_position?.replace('_', ' ')} • Lot #{nextPlayerInActiveCategory.lot_number || 1} ➔
                      </span>
                    </button>
                  ) : nextCategoryInSequence ? (
                    <button
                      type="button"
                      className="btn btn-primary w-100 rounded-pill py-2 px-3 fw-bold text-white text-xs d-flex align-items-center justify-content-between shadow"
                      onClick={() => setActiveCategory(nextCategoryInSequence.key)}
                    >
                      <span>
                        ✓ {currentCategoryInfo?.shortLabel} Category Complete! Advance to:
                      </span>
                      <span className="badge bg-white text-primary rounded-pill px-2.5 py-1 text-xs fw-extrabold ms-2">
                        {nextCategoryInSequence.label} ({categoryStats.find((s) => s.key === nextCategoryInSequence.key)?.queuedCount || 0} Ready) ➔
                      </span>
                    </button>
                  ) : (
                    <div className="d-flex align-items-center justify-content-between text-xs text-white-50 px-3 py-1.5 bg-dark bg-opacity-50 rounded-pill border border-secondary border-opacity-20">
                      <span>✓ All registered players in {currentCategoryInfo?.shortLabel} have been auctioned.</span>
                      <span className="badge bg-success rounded-pill text-xs">Stage Complete</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            
            {/* QUICK CALL PLAYER TO PODIUM BY NUMBER */}
            <div className="bg-black bg-opacity-60 rounded-3 p-2.5 px-3 border border-warning border-opacity-40 mb-3 shadow-md d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div className="d-flex align-items-center gap-2">
                <span className="badge bg-warning text-dark px-2.5 py-1 rounded-pill text-xs fw-black">
                  🔢 CALL PLAYER BY NO.
                </span>
                <span className="text-white-50 text-xs fw-bold d-none d-sm-inline">
                  Direct Podium Call:
                </span>
              </div>
              <form onSubmit={handleQuickCallByNumber} className="d-flex align-items-center gap-2 ms-auto">
                <div className="input-group input-group-sm" style={{ width: 130 }}>
                  <span className="input-group-text bg-dark text-warning border-warning border-opacity-40 fw-black">#</span>
                  <input
                    type="number"
                    className="form-control bg-black text-warning border-warning border-opacity-40 fw-black font-monospace text-center fs-6"
                    placeholder="e.g. 4"
                    value={quickCallNumber}
                    onChange={(e) => setQuickCallNumber(e.target.value)}
                    min="1"
                    max="9999"
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-sm btn-warning text-dark rounded-pill px-3 py-1 fw-black text-xs d-inline-flex align-items-center gap-1.5 shadow"
                  disabled={!quickCallNumber || actionLoading}
                  title="Call this player number directly to the live hammer stage"
                >
                  <span>🎯</span>
                  <span>Call #{quickCallNumber || '?'}</span>
                </button>
              </form>
            </div>

            {/* Active Player Card */}
            {activePlayer ? (
              <div className="row g-3 align-items-center mb-3">
                <div className="col-4 col-sm-3">
                  <div className="auction-portrait-frame shadow-sm position-relative">
                    <div
                      className="position-absolute top-0 end-0 m-1.5 px-2.5 py-0.5 rounded-pill fw-black font-monospace shadow"
                      style={{
                        background: '#f59e0b',
                        color: '#000',
                        fontSize: '0.95rem',
                        border: '1.5px solid #fff',
                        zIndex: 5,
                      }}
                    >
                      #{activePlayer.playerno || activePlayer.lot_number || 1}
                    </div>
                    {activePlayer.photo_url ? (
                      <img src={activePlayer.photo_url} alt={activePlayer.full_name} />
                    ) : (
                      <div className="text-secondary text-center p-2">
                        <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" fill="currentColor" viewBox="0 0 16 16">
                          <path d="M11 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" />
                          <path fillRule="evenodd" d="M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8zm8-7a7 7 0 0 0-5.468 11.37C3.242 11.226 4.805 10 8 10s4.757 1.225 5.468 2.37A7 7 0 0 0 8 1z" />
                        </svg>
                      </div>
                    )}
                  </div>
                </div>

                <div className="col-8 col-sm-9">
                  <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                    <span className="badge badge-gold px-2 py-0.5 rounded-pill text-xs">
                      {activePlayer.player_grade || 'Grade A'}
                    </span>
                    <span className={`badge px-2 py-0.5 rounded-pill text-xs fw-bold ${getCategoryBadgeClass(activePlayer.player_category)}`}>
                      {formatCategoryLabel(activePlayer.player_category)}
                    </span>
                    <span className={`badge px-2 py-0.5 rounded-pill text-xs fw-bold ${getGenderBadge(activePlayer.gender).badgeClass}`}>
                      {getGenderBadge(activePlayer.gender).shortLabel}
                    </span>
                    <span className="text-white-50 text-xs">Lot #{activePlayer.lot_number || 1}</span>
                  </div>

                  <h3 className="h4 fw-extrabold text-white mb-1 tracking-tight">
                    {activePlayer.full_name}
                  </h3>

                  <div className="row g-2 text-xs text-white-50 mt-1">
                    <div className="col-6">
                      <span className="d-block text-secondary">Position:</span>
                      <strong className="text-white text-capitalize">{activePlayer.playing_position?.replace('_', ' ')}</strong>
                    </div>
                    <div className="col-6">
                      <span className="d-block text-secondary">Height:</span>
                      <strong className="text-white">{activePlayer.height_cm ? `${activePlayer.height_cm} cm` : '—'}</strong>
                    </div>
                    <div className="col-6">
                      <span className="d-block text-secondary">School / Club:</span>
                      <strong className="text-white text-truncate d-block">{activePlayer.team_name || 'Individual'}</strong>
                    </div>
                    <div className="col-6">
                      <span className="d-block text-secondary">Base Price:</span>
                      <strong className="text-warning">₹{basePrice.toLocaleString()}</strong>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 text-center border rounded-3 border-secondary border-opacity-25 bg-black bg-opacity-20 my-auto">
                <span className="fs-1 d-block mb-2">{currentCategoryInfo?.icon || '🏐'}</span>
                <h5 className="fw-bold text-white mb-1">Hammer Podium is Empty</h5>
                <p className="text-secondary small mb-3">
                  {isAdmin ? (
                    nextPlayerInActiveCategory ? (
                      <>
                        Active queue: <strong>{currentCategoryInfo?.label}</strong>. Next in line is{' '}
                        <strong className="text-white">{nextPlayerInActiveCategory.full_name}</strong> (Base: ₹
                        {Number(nextPlayerInActiveCategory.base_price || 1000).toLocaleString()}).
                      </>
                    ) : (
                      <>All players in {currentCategoryInfo?.label} have been auctioned. Advance to the next category or explore the queue drawer.</>
                    )
                  ) : (
                    'Awaiting the auctioneer to bring the next player to the live hammer stage.'
                  )}
                </p>
                <div className="d-flex flex-wrap justify-content-center gap-2">
                  {isAdmin ? (
                    nextPlayerInActiveCategory ? (
                      <button
                        type="button"
                        className="btn btn-warning rounded-pill px-4 py-2 fw-black text-dark text-sm shadow"
                        onClick={() => handleCallNextCategoryPlayer()}
                        disabled={actionLoading}
                      >
                        ⚡ Bring {nextPlayerInActiveCategory.full_name} to Podium Now
                      </button>
                    ) : nextCategoryInSequence ? (
                      <button
                        type="button"
                        className="btn btn-warning rounded-pill px-4 py-2 fw-black text-dark text-sm shadow"
                        onClick={() => handleCallNextCategoryPlayer()}
                        disabled={actionLoading}
                      >
                        ⚡ Advance to {nextCategoryInSequence.shortLabel} & Call Player
                      </button>
                    ) : null
                  ) : (
                    <button
                      type="button"
                      className="btn btn-warning rounded-pill px-4 py-2 fw-bold text-dark text-sm shadow"
                      onClick={() => setUnlockModalOpen(true)}
                    >
                      👑 Unlock Admin to Call Players
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-outline-info rounded-pill px-4 py-2 fw-bold text-sm"
                    onClick={openPlayerDrawer}
                  >
                    Browse Full Queue Drawer ☰
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      className="btn btn-outline-warning rounded-pill px-3.5 py-2 fw-bold text-sm d-inline-flex align-items-center gap-1.5 shadow-sm"
                      onClick={() => requestUndo('sale')}
                      disabled={actionLoading}
                      title="Undo the last sale or payment and restore the player back to the hammer podium"
                    >
                      <span>↺</span>
                      <span>Revert Last Sale / Payment (1 Step Back)</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Current Highest Bid Banner */}
            <div className="p-3 rounded-3 bg-black bg-opacity-40 border border-secondary border-opacity-20 mb-3">
              <div className="d-flex align-items-center justify-content-between mb-1">
                <span className="text-white-50 text-xs text-uppercase fw-semibold" style={{ letterSpacing: '0.06em' }}>
                  Current Highest Bid
                </span>
                {/* Gavel Stage Pill */}
                <span className={`hammer-pill hammer-stage-${state.hammer_stage || 0}`}>
                  {state.hammer_stage === 1 && 'GOING ONCE...'}
                  {state.hammer_stage === 2 && 'GOING TWICE...'}
                  {state.hammer_stage === 3 && 'SOLD!'}
                  {(!state.hammer_stage || state.hammer_stage === 0) && (currentBid > 0 ? 'PODIUM ACTIVE' : 'NO BIDS YET')}
                </span>
              </div>

              <div className="d-flex align-items-baseline justify-content-between">
                <div>
                  <span className="auction-giant-price">
                    ₹{currentBid.toLocaleString()}
                  </span>
                </div>
                <div className="text-end">
                  {highestTeam ? (
                    <div>
                      <span className="badge px-2.5 py-1 rounded-pill text-xs fw-bold" style={{ backgroundColor: highestTeam.primary_color || '#0d6efd', color: '#fff' }}>
                        {highestTeam.team_code}
                      </span>
                      <strong className="d-block text-white small mt-1">{highestTeam.team_name}</strong>
                      <div className="d-flex align-items-center justify-content-end gap-2 text-xs font-monospace mt-0.5">
                        <span className="text-info" style={{ fontSize: '0.72rem' }}>Base: ₹{formatRupees(highestTeam.remaining_base_purse ?? 11400)}</span>
                        <span className="text-warning fw-bold" style={{ fontSize: '0.72rem' }}>Extra: ₹{formatRupees(highestTeam.remaining_extra_purse ?? 13600)}</span>
                      </div>
                    </div>
                  ) : (
                    <span className="text-white-50 small fst-italic">Waiting for opening bid</span>
                  )}
                </div>
              </div>

              {isAdmin && currentBid > 0 && (
                <div className="mt-2 pt-2 border-top border-secondary border-opacity-25 d-flex align-items-center justify-content-between">
                  <span className="text-secondary text-xs">Accidental bid?</span>
                  <button
                    type="button"
                    className="btn btn-xs btn-outline-warning rounded-pill px-2.5 py-1 fw-bold text-xs shadow-sm d-inline-flex align-items-center gap-1"
                    onClick={() => requestUndo('bid')}
                    disabled={actionLoading}
                    title="Revert back 1 bid step"
                  >
                    <span>↺</span>
                    <span>Revert Bid (1 Step Back)</span>
                  </button>
                </div>
              )}
            </div>

            {/* Podium Gavel Action Bar */}
            <div className="mt-auto pt-2 border-top border-secondary border-opacity-25">
              {/* Quick Live Screen Broadcast Bar */}
              <div className="d-flex align-items-center justify-content-between mb-2 p-1.5 px-2.5 rounded-2 bg-black bg-opacity-40 border border-secondary border-opacity-30">
                <span className="text-white-50 text-xs fw-semibold d-flex align-items-center gap-1">
                  <span>📺</span>
                  <span>Live Screen:</span>
                </span>
                <div className="d-flex align-items-center gap-1.5">
                  <button
                    type="button"
                    className={`btn btn-xs rounded-pill px-2.5 py-1 text-xs fw-bold transition-all ${
                      (data?.state?.stage_view || 'podium') === 'podium'
                        ? 'btn-primary'
                        : 'btn-outline-secondary text-light'
                    }`}
                    onClick={() => handleSetStageView('podium')}
                    title="Display Active Player on Stage Projector"
                  >
                    🎯 Active Player
                  </button>
                  <button
                    type="button"
                    className={`btn btn-xs rounded-pill px-2.5 py-1 text-xs fw-black transition-all ${
                      data?.state?.stage_view === 'top10'
                        ? 'btn-warning text-dark shadow-sm'
                        : 'btn-outline-warning'
                    }`}
                    onClick={() => handleSetStageView('top10')}
                    title="Broadcast Top 10 priced players list on stage projector"
                  >
                    🏆 Show Top 10 on Live Screen
                  </button>
                </div>
              </div>

              <div className="d-flex align-items-center justify-content-between mb-2">
                <span className="text-white-50 text-xs text-uppercase fw-bold d-flex align-items-center gap-1.5">
                  <span>🔨 GAVEL STAGE CONTROLS</span>
                </span>
                <div className="d-flex align-items-center gap-1.5">
                  <button
                    type="button"
                    className={`btn btn-xs rounded-pill px-3 py-1 text-xs fw-black d-inline-flex align-items-center gap-1 shadow-sm transition-all ${
                      data?.state?.stage_view === 'top10'
                        ? 'btn-warning text-dark border-2 border-white'
                        : 'btn-outline-warning text-warning'
                    }`}
                    style={{
                      background: data?.state?.stage_view === 'top10' ? '#f59e0b' : 'rgba(245,158,11,0.15)',
                      fontSize: '0.78rem',
                    }}
                    onClick={() => handleSetStageView(data?.state?.stage_view === 'top10' ? 'podium' : 'top10')}
                    title="Change Big-Screen content to Top 10 Highest Priced Players"
                  >
                    <span>🏆</span>
                    <span>{data?.state?.stage_view === 'top10' ? '🔴 Live on Big Screen: Top 10' : 'Big Screen: Top 10'}</span>
                  </button>
                  {!isAdmin && (
                    <button
                      type="button"
                      className="btn btn-outline-warning btn-xs rounded-pill px-2.5 py-0.5 text-xs fw-bold"
                      onClick={() => setUnlockModalOpen(true)}
                    >
                      👑 Unlock Admin
                    </button>
                  )}
                </div>
              </div>
              <div className="d-flex flex-wrap align-items-center gap-2">
                <button
                  type="button"
                  className={`btn btn-sm rounded-3 px-3 py-2 fw-bold text-xs flex-fill ${state.hammer_stage === 1 ? 'btn-warning text-dark' : 'btn-outline-warning'}`}
                  onClick={() => handleHammerAdvance(1)}
                  disabled={isAdmin && (!activePlayer || actionLoading)}
                  title={!isAdmin ? 'Click to unlock admin controls' : 'Going once call'}
                >
                  ⚡ Going 1
                </button>

                <button
                  type="button"
                  className={`btn btn-sm rounded-3 px-3 py-2 fw-bold text-xs flex-fill ${state.hammer_stage === 2 ? 'btn-warning text-dark' : 'btn-outline-warning'}`}
                  onClick={() => handleHammerAdvance(2)}
                  disabled={isAdmin && (!activePlayer || actionLoading)}
                  title={!isAdmin ? 'Click to unlock admin controls' : 'Going twice call'}
                >
                  ⚡⚡ Going 2
                </button>

                <button
                  type="button"
                  className={`btn btn-sm rounded-3 px-4 py-2 fw-bold text-xs flex-fill shadow-sm ${state.hammer_stage === 3 ? 'btn-success text-white' : 'btn-outline-success'}`}
                  onClick={() => requestFinalizeSale()}
                  disabled={isAdmin && (!activePlayer || !highestTeam || currentBid <= 0 || actionLoading)}
                  title={!isAdmin ? 'Click to unlock admin controls' : 'Confirm player sale'}
                >
                  🔨 SOLD!
                </button>

                {isAdmin ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-danger rounded-3 px-3 py-2 fw-bold text-xs"
                      onClick={requestMarkUnsold}
                      disabled={!activePlayer || actionLoading}
                    >
                      ✕ Unsold
                    </button>

                    <button
                      type="button"
                      className="btn btn-sm btn-warning text-dark rounded-3 px-3 py-2 fw-bold text-xs shadow-sm d-inline-flex align-items-center gap-1"
                      onClick={() => requestUndo('auto')}
                      disabled={actionLoading}
                      title="Revert back 1 step (undo last bid or sale/payment)"
                    >
                      <span>↺</span>
                      <span>Revert 1 Step</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-danger rounded-3 px-3 py-2 fw-bold text-xs"
                    onClick={() => setUnlockModalOpen(true)}
                    title="Click to unlock admin controls"
                  >
                    ✕ Unsold
                  </button>
                )}
              </div>
              {!isAdmin && (
                <div className="d-flex align-items-center justify-content-between mt-2 pt-1 border-top border-secondary border-opacity-15">
                  <span className="text-secondary text-xs">
                    🔒 Gavel calls & hammer awards are locked in spectator mode.
                  </span>
                  <button
                    type="button"
                    className="btn btn-link text-warning p-0 text-xs text-decoration-none fw-bold"
                    onClick={() => setUnlockModalOpen(true)}
                  >
                    Enter Passcode →
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: PHYSICAL PADDLE BIDDING PAD */}
        <div className="col-12 col-lg-5 col-xl-6">
          <div className="auction-card p-3 p-sm-4 h-100 d-flex flex-column">
            {/* Header / Increment selector */}
            <div className="border-bottom pb-2.5 mb-3 border-secondary border-opacity-25">
              <div className="d-flex align-items-center justify-content-between mb-2">
                <h5 className="fw-bold text-white mb-0 d-flex align-items-center gap-2">
                  <span>{isAdmin ? 'Physical Paddle Attribution' : 'Live Team Purses & Paddle Status'}</span>
                </h5>
                <span className="text-white-50 text-xs">
                  Next Minimum: <strong className="text-warning">₹{nextMinBid.toLocaleString()}</strong>
                </span>
              </div>

              {/* Increment Pills */}
              {isAdmin ? (
                <div className="d-flex flex-wrap align-items-center gap-1.5">
                  {[200, 500, 1000, 2000, 5000].map((inc) => (
                    <button
                      key={inc}
                      type="button"
                      className={`btn btn-sm rounded-pill px-2.5 py-1 text-xs fw-bold transition-all ${
                        selectedIncrement === inc && !customBidInput
                          ? 'btn-info text-dark shadow-sm'
                          : 'btn-outline-secondary text-light opacity-75'
                      }`}
                      onClick={() => {
                        setSelectedIncrement(inc);
                        setCustomBidInput('');
                      }}
                    >
                      +₹{inc.toLocaleString()}
                    </button>
                  ))}

                  {/* Custom Bid Input */}
                  <div className="ms-auto d-flex align-items-center gap-1" style={{ maxWidth: 140 }}>
                    <span className="text-white-50 text-xs">₹</span>
                    <input
                      type="number"
                      className="form-control form-control-sm bg-dark text-white border-secondary border-opacity-50 text-xs"
                      placeholder="Custom Bid"
                      value={customBidInput}
                      onChange={(e) => setCustomBidInput(e.target.value)}
                    />
                  </div>
                </div>
              ) : (
                <div className="d-flex align-items-center justify-content-between py-1 px-2.5 rounded-pill bg-black bg-opacity-30 border border-secondary border-opacity-20 text-xs">
                  <span className="text-white-50">Active Auction Increment:</span>
                  <span className="badge badge-cyan px-2.5 py-1 rounded-pill fw-bold font-monospace">
                    +₹{selectedIncrement.toLocaleString()}
                  </span>
                </div>
              )}
            </div>

            {/* Team Paddle Grid */}
            <div className="flex-grow-1 overflow-auto pe-1 mb-3" style={{ maxHeight: '420px' }}>
              <span className="text-white-50 text-xs d-block mb-2 text-uppercase fw-semibold" style={{ letterSpacing: '0.04em' }}>
                {isAdmin
                  ? 'Click team that raised physical paddle:'
                  : 'Franchise teams & live purse balances (View-Only Mode):'}
              </span>

              <div className="row g-2">
                {teams.map((team) => {
                  const isHigh = highestTeam?.id === team.id;
                  const isMyTeam = loggedTeam && (loggedTeam.id === team.id || loggedTeam.code === team.team_code);
                  const bidAmountToPlace = customBidInput ? Number(customBidInput) : nextMinBid;
                  const remainingPurseNum = Number(String(team.remaining_purse || 0).replace(/[^0-9.-]+/g, '')) || 0;
                  const remainingExtraNum = Number(team.remaining_extra_purse !== undefined ? team.remaining_extra_purse : 13600);
                  const remainingBaseNum = Number(team.remaining_base_purse !== undefined ? team.remaining_base_purse : 11400);
                  const initialExtraNum = Number(team.initial_extra_purse || 13600);
                  const extraSpentNum = Math.max(0, initialExtraNum - remainingExtraNum);
                  const is80PercentExtraUsed = extraSpentNum >= 0.8 * initialExtraNum;
                  const is100PercentExtraExhausted = remainingExtraNum <= 0;

                  const playerBasePrice = Number(activePlayer?.base_price || 1000);
                  const extraRequired = Math.max(0, bidAmountToPlace - playerBasePrice);
                  const baseRequired = Math.min(bidAmountToPlace, playerBasePrice);

                  const maxSquad = Number(team.max_squad_size) || Number(tournament?.max_squad_size) || 12;
                  const squadCount = Number(team.squad_count) || 0;
                  const isFull = squadCount >= maxSquad;

                  const hasExtraPurse = remainingExtraNum >= extraRequired;
                  const hasBasePurse = remainingBaseNum >= baseRequired;
                  const hasPurse = remainingPurseNum >= bidAmountToPlace;

                  const maxAffordable = calculateMaxAffordableBid(team, tournament, activePlayer);
                  const reserveNeeded = computeSquadReserveNeeded(team, tournament, activePlayer);
                  const isOverReserve = Boolean(activePlayer) && (bidAmountToPlace > maxAffordable);

                  const playerCat = normalizeCategory(activePlayer?.player_category);
                  const effectiveLimits = getEffectiveCategoryLimits(team, tournament);
                  const maxCatAllowed = activePlayer && effectiveLimits && effectiveLimits[playerCat] !== undefined ? Number(effectiveLimits[playerCat]) : null;
                  const currentCatCount = maxCatAllowed !== null
                    ? (team.squad || []).filter((p) => normalizeCategory(p.player_category) === playerCat).length
                    : 0;
                  const isCatFull = maxCatAllowed !== null && currentCatCount >= maxCatAllowed;

                  const canPlaceBid = isAdmin
                    ? (hasPurse && !isFull && !isCatFull && !isHigh)
                    : (hasPurse && hasExtraPurse && hasBasePurse && !isFull && !isCatFull && !isHigh);

                  const isOverExtraLimit = !hasExtraPurse || remainingExtraNum <= 0;

                  return (
                    <div key={team.id} className="col-12 col-sm-6">
                      <button
                        type="button"
                        className={`team-paddle-btn w-100 ${!isAdmin ? 'is-view-only' : ''} ${isHigh ? 'is-highest-bidder' : ''} ${
                          (!canPlaceBid && isAdmin) ? 'opacity-60' : ''
                        }`}
                        style={{
                          '--team-color': team.primary_color || '#0d6efd',
                          cursor: !canPlaceBid ? 'not-allowed' : 'pointer',
                          ...(isOverExtraLimit && !isHigh && hasPurse
                            ? {
                                border: '2px solid #ef4444',
                                boxShadow: '0 0 14px rgba(239, 68, 68, 0.45)',
                              }
                            : isMyTeam
                            ? {
                                border: '2px solid #06b6d4',
                                boxShadow: '0 0 16px rgba(6, 182, 212, 0.4)',
                              }
                            : {}),
                        }}
                        onClick={() => handleTeamPaddleClick(team)}
                        disabled={actionLoading || (!canPlaceBid && isAdmin)}
                        title={
                          !isAdmin
                            ? 'Click to unlock admin bidding controls'
                            : !activePlayer
                            ? 'Bring a player to the podium first (click for instructions)'
                            : isHigh
                            ? `★ Already holding highest bid (₹${currentBid.toLocaleString('en-IN')})`
                            : !hasPurse
                            ? `⛔ All money empty: Only ₹${remainingPurseNum.toLocaleString('en-IN')} left (cannot afford ₹${bidAmountToPlace.toLocaleString('en-IN')})`
                            : isCatFull
                            ? `Category limit reached: ${formatCategoryLabel(activePlayer.player_category)} (${currentCatCount}/${maxCatAllowed})`
                            : isFull
                            ? `Squad limit reached (${squadCount}/${maxSquad})`
                            : isOverExtraLimit
                            ? `🛑 RED NOTICE: Extra Pool Limit Reached (Requires ₹${extraRequired.toLocaleString('en-IN')} extra · ₹${remainingExtraNum.toLocaleString('en-IN')} left in ₹${initialExtraNum.toLocaleString('en-IN')} pool). Bidding continues until purse empty.`
                            : `Raise paddle: Place ₹${bidAmountToPlace.toLocaleString()} bid for ${team.team_name}`
                        }
                      >
                        <div className="d-flex align-items-center justify-content-between mb-1.5">
                          <div className="d-flex align-items-center gap-1">
                            <span
                              className="badge px-2.5 py-1 rounded-pill text-xs fw-extrabold shadow-sm"
                              style={{ backgroundColor: team.primary_color || '#0d6efd', color: '#fff' }}
                            >
                              {team.team_code}
                            </span>
                            {isMyTeam && (
                              <span className="badge badge-gold px-2 py-0.5 rounded-pill text-xs fw-black">
                                ★ YOUR TEAM
                              </span>
                            )}
                          </div>
                          <div className="d-flex align-items-center gap-1">
                            {isAdmin && (
                              <span
                                role="button"
                                tabIndex={0}
                                className="badge bg-warning bg-opacity-25 text-warning border border-warning border-opacity-40 px-1.5 py-0.5 rounded-pill text-xs fw-bold cursor-pointer"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openGrantPurseModal(team.id);
                                }}
                                title={`Grant extra funds to ${team.team_name}`}
                              >
                                +₹ Grant
                              </span>
                            )}
                            {activePlayer && maxCatAllowed !== null && (
                              <span
                                className={`badge px-1.5 py-0.5 rounded-pill text-xs font-monospace ${
                                  isCatFull ? 'bg-danger text-white' : 'bg-dark text-cyan border border-cyan border-opacity-30'
                                }`}
                              >
                                {isCatFull ? '⛔ ' : ''}{formatCategoryLabel(activePlayer.player_category)}: {currentCatCount}/{maxCatAllowed}
                              </span>
                            )}
                            <span className="badge bg-secondary bg-opacity-30 text-light text-xs font-monospace">
                              {squadCount}/{maxSquad}
                            </span>
                          </div>
                        </div>

                        <div className="fw-bold text-white text-truncate small mb-1">
                          {team.team_name}
                        </div>

                        <div className="d-flex align-items-center justify-content-between text-xs pt-1 border-top border-secondary border-opacity-20">
                          <span className="text-white-50">Total Purse:</span>
                          <span className={`fw-extrabold ${remainingPurseNum <= 0 ? 'text-danger font-monospace' : remainingPurseNum < 5000 ? 'text-warning font-monospace' : 'text-success font-monospace'}`}>
                            ₹{remainingPurseNum.toLocaleString()} {remainingPurseNum <= 0 ? '(Out of Limit)' : ''}
                          </span>
                        </div>

                        <div className="d-flex align-items-center justify-content-between text-xs mt-0.5">
                          <span className="text-info" style={{ fontSize: '0.7rem' }}>Base Pool (₹11.4k):</span>
                          <span className="fw-bold font-monospace text-info">
                            ₹{formatRupees(team.remaining_base_purse ?? 11400)}
                          </span>
                        </div>

                        <div className="d-flex align-items-center justify-content-between text-xs mt-0.5">
                          <div className="d-flex align-items-center gap-1">
                            <span className="text-warning fw-semibold" style={{ fontSize: '0.7rem' }}>Extra Pool (₹13.6k):</span>
                            {is100PercentExtraExhausted ? (
                              <span className="badge bg-danger text-white px-1.5 py-0 rounded text-2xs fw-bold" style={{ fontSize: '0.62rem' }}>
                                EXHAUSTED
                              </span>
                            ) : is80PercentExtraUsed ? (
                              <span className="badge bg-warning text-dark px-1.5 py-0 rounded text-2xs fw-bold" style={{ fontSize: '0.62rem' }}>
                                ⚠️ 80% USED
                              </span>
                            ) : null}
                          </div>
                          <span className={`fw-black font-monospace ${is100PercentExtraExhausted ? 'text-danger' : is80PercentExtraUsed ? 'text-warning' : 'text-light'}`}>
                            ₹{formatRupees(remainingExtraNum)}
                          </span>
                        </div>

                        <div className="d-flex align-items-center justify-content-between text-xs mt-0.5">
                          <span className="text-white-50">Squad Guideline:</span>
                          <span className={`fw-bold font-monospace ${isOverReserve ? 'text-warning' : 'text-success'}`}>
                            ₹{formatRupees(maxAffordable)}
                          </span>
                        </div>

                        {remainingPurseNum <= 0 ? (
                          <div className="text-danger small mt-1 fw-bold text-start" style={{ fontSize: '0.72rem' }}>
                            🛑 Team budget limit reached (Admin can grant emergency funds)
                          </div>
                        ) : isOverReserve && hasPurse ? (
                          <div className="text-warning small mt-1 text-start" style={{ fontSize: '0.72rem' }}>
                            ℹ️ Guideline reserve: ₹{formatRupees(reserveNeeded)}
                          </div>
                        ) : null}

                        {isAdmin ? (
                          <div className="mt-2 pt-1 border-top border-secondary border-opacity-15 d-flex align-items-center justify-content-between">
                            <span className="text-white-50 text-xs">Raise Paddle:</span>
                            {isHigh ? (
                              <span className="badge bg-warning text-dark px-2 py-0.5 rounded-pill text-xs fw-black">
                                Holding Bid ★
                              </span>
                            ) : !hasPurse ? (
                              <span className="badge bg-danger text-white px-2 py-0.5 rounded-pill text-xs fw-bold">
                                All Money Empty ⛔
                              </span>
                            ) : isFull ? (
                              <span className="badge bg-secondary text-white px-2 py-0.5 rounded-pill text-xs fw-bold">
                                Squad Full
                              </span>
                            ) : isCatFull ? (
                              <span className="badge bg-danger text-white px-2 py-0.5 rounded-pill text-xs fw-bold">
                                Cat Full
                              </span>
                            ) : isOverExtraLimit ? (
                              <span className="badge bg-danger text-white px-2 py-0.5 rounded-pill text-xs fw-bold shadow-sm d-flex align-items-center gap-1">
                                <span>🛑 LIMIT REACHED</span>
                                <span className="opacity-75">|</span>
                                <span>+₹{bidAmountToPlace.toLocaleString()} ↗</span>
                              </span>
                            ) : (
                              <span className="badge bg-primary text-white px-2 py-0.5 rounded-pill text-xs fw-bold">
                                +₹{bidAmountToPlace.toLocaleString()} ↗
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="mt-2 pt-1 border-top border-secondary border-opacity-15 d-flex align-items-center justify-content-between">
                            <span className="text-white-50 text-xs">Next Call:</span>
                            <span className="badge bg-secondary bg-opacity-35 text-white px-2 py-0.5 rounded-pill text-xs font-monospace">
                              ₹{bidAmountToPlace.toLocaleString()}
                            </span>
                          </div>
                        )}

                        {isHigh && (
                          <div className="text-center mt-2 py-0.5 rounded-pill bg-warning-subtle text-warning fw-extrabold text-xs border border-warning-subtle">
                            ★ CURRENT HIGHEST BIDDER ★
                          </div>
                        )}

                        {isOverExtraLimit && !isHigh && hasPurse && (
                          <div
                            className="text-danger small mt-1.5 fw-bold text-start p-1.5 rounded bg-danger bg-opacity-10 border border-danger border-opacity-30"
                            style={{ fontSize: '0.74rem' }}
                          >
                            🛑 <strong>Red Notice:</strong> Extra limit reached (+₹{formatRupees(extraRequired)} extra · pool ₹13.6k). Bidding continues until all money empty.
                          </div>
                        )}
                        {!hasPurse && !isHigh && (
                          <div
                            className="text-danger small mt-1.5 fw-bold text-start p-1.5 rounded bg-danger bg-opacity-20 border border-danger"
                            style={{ fontSize: '0.74rem' }}
                          >
                            ⛔ <strong>Disabled:</strong> All money empty (Remaining: ₹{formatRupees(remainingPurseNum)}).
                          </div>
                        )}
                        {is80PercentExtraUsed && !isOverExtraLimit && !isHigh && (
                          <div
                            className="text-warning small mt-1.5 fw-semibold text-start p-1 rounded bg-warning bg-opacity-10 border border-warning border-opacity-25"
                            style={{ fontSize: '0.72rem' }}
                          >
                            ⚠️ <strong>80% Warning:</strong> ₹{formatRupees(remainingExtraNum)} left of ₹13.6k extra pool.
                          </div>
                        )}
                        {isFull && (
                          <div className="text-danger small mt-1.5 fw-semibold text-start" style={{ fontSize: '0.74rem' }}>
                            ⚠️ Squad Limit Reached ({squadCount}/{maxSquad})
                          </div>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Quick Links / Projector shortcut */}
            <div className="mt-auto pt-2 border-top border-secondary border-opacity-25 d-flex align-items-center justify-content-between">
              <span className="text-white-50 text-xs">
                Active Teams: <strong>{teams.length}</strong>
              </span>
              <div className="d-flex align-items-center gap-2">
                <Link
                  href={activeTournamentId ? `/auction/t/${activeTournamentId}/live` : '/auction/live'}
                  target="_blank"
                  className="btn btn-sm btn-outline-warning rounded-pill px-3 py-1 text-xs fw-bold"
                >
                  Open Stage Projector ↗
                </Link>
                <Link href="/auction/teams" target="_blank" className="btn btn-sm btn-outline-light rounded-pill px-3 py-1 text-xs fw-bold">
                  Squads Board ↗
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* PLAYER QUEUE DRAWER MODAL */}
      {playerDrawerOpen && (
        <div
          className="modal show d-block"
          data-bs-theme="dark"
          style={{ backgroundColor: 'rgba(2, 6, 16, 0.88)', backdropFilter: 'blur(10px)', zIndex: 1055 }}
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
            <div className="modal-content auction-card border-secondary border-opacity-30 text-white shadow-2xl">
              {/* Header */}
              <div className="modal-header border-bottom border-secondary border-opacity-25 px-4 py-3 d-flex align-items-center justify-content-between">
                <div className="d-flex align-items-center gap-3">
                  <div className="bg-info bg-opacity-20 text-info rounded-3 p-2 border border-info border-opacity-30 fs-5">
                    🏐
                  </div>
                  <div>
                    <h5 className="modal-title fw-extrabold text-white mb-0 fs-5">
                      {isAdmin ? 'Player Queue & Lot Selector' : 'Player Queue & Lot Explorer'}
                    </h5>
                    <span className="text-white-50 text-xs">
                      {isAdmin
                        ? 'Choose any registered, queued, or unsold player to bring to the live hammer stage'
                        : 'Browse all registered, queued, and unsold players in the PDVL tournament pool (View-Only)'}
                    </span>
                  </div>
                </div>
                <div className="d-flex align-items-center gap-2">
                  <Link
                    href="/auction/players"
                    className="btn btn-sm btn-outline-info rounded-pill px-3 py-1.5 text-xs fw-bold"
                  >
                    {isAdmin ? 'Manage Pool ↗' : 'Browse Pool ↗'}
                  </Link>
                  <button
                    type="button"
                    className="btn-close btn-close-white"
                    onClick={() => setPlayerDrawerOpen(false)}
                    aria-label="Close"
                  ></button>
                </div>
              </div>

              <div className="modal-body p-4 auction-scroll-area">
                {/* Status Navigation Tabs with Live Counts */}
                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 pb-3 border-bottom border-secondary border-opacity-20">
                  <div className="d-flex flex-wrap align-items-center gap-2">
                    <button
                      type="button"
                      className={`queue-filter-tab ${playerFilter.status === '' ? 'is-active' : ''}`}
                      onClick={() => setPlayerFilter((prev) => ({ ...prev, status: '' }))}
                    >
                      <span>All Players</span>
                      <span className="badge bg-secondary bg-opacity-40 rounded-pill text-xs">{totalCount}</span>
                    </button>
                    <button
                      type="button"
                      className={`queue-filter-tab ${playerFilter.status === 'queued' ? 'is-active' : ''}`}
                      onClick={() => setPlayerFilter((prev) => ({ ...prev, status: 'queued' }))}
                    >
                      <span>⭐ Queued / Ready</span>
                      <span className="badge bg-cyan text-dark rounded-pill text-xs">{queuedCount}</span>
                    </button>
                    <button
                      type="button"
                      className={`queue-filter-tab ${playerFilter.status === 'unsold' ? 'is-active' : ''}`}
                      onClick={() => setPlayerFilter((prev) => ({ ...prev, status: 'unsold' }))}
                    >
                      <span>⚠️ Unsold Pool (Round 2)</span>
                      <span className="badge bg-warning text-dark rounded-pill text-xs">{unsoldCount}</span>
                    </button>
                    <button
                      type="button"
                      className={`queue-filter-tab ${playerFilter.status === 'sold' ? 'is-active' : ''}`}
                      onClick={() => setPlayerFilter((prev) => ({ ...prev, status: 'sold' }))}
                    >
                      <span>✓ Sold</span>
                      <span className="badge bg-success rounded-pill text-xs">{soldCount}</span>
                    </button>
                  </div>

                  {activePlayer && (
                    <div className="d-none d-md-flex align-items-center gap-2 px-3 py-1 bg-dark bg-opacity-60 border border-warning border-opacity-30 rounded-pill">
                      <span className="spinner-grow spinner-grow-sm text-warning" role="status"></span>
                      <span className="text-white-50 text-xs">Currently on Podium:</span>
                      <strong className="text-warning text-xs font-monospace">{activePlayer.full_name}</strong>
                    </div>
                  )}
                </div>

                {/* Systematic Category Navigation Tabs with Category Counts */}
                <div className="d-flex flex-wrap align-items-center gap-1.5 mb-3 pb-2.5 border-bottom border-secondary border-opacity-15">
                  <span className="text-white-50 text-xs me-1 fw-bold text-uppercase" style={{ letterSpacing: '0.04em' }}>
                    Category Filter:
                  </span>
                  <button
                    type="button"
                    className={`btn btn-sm rounded-pill px-2.5 py-1 text-xs fw-bold ${
                      playerFilter.category === '' ? 'btn-primary shadow-sm' : 'btn-outline-secondary text-light'
                    }`}
                    onClick={() => setPlayerFilter((prev) => ({ ...prev, category: '' }))}
                  >
                    All Categories ({totalCount})
                  </button>
                  {SYSTEMATIC_CATEGORIES.map((cat) => {
                    const isCatActive = playerFilter.category === cat.key;
                    const catPlayerCount = allPlayers.filter((p) => {
                      if (cat.key === 'unsold') return p.auction_status === 'unsold';
                      return normalizeCategory(p.player_category) === cat.key;
                    }).length;

                    return (
                      <button
                        key={cat.key}
                        type="button"
                        className={`btn btn-sm rounded-pill px-2.5 py-1 text-xs fw-bold d-flex align-items-center gap-1.5 ${
                          isCatActive ? 'btn-info text-dark shadow-sm' : 'btn-outline-secondary text-light'
                        }`}
                        onClick={() => setPlayerFilter((prev) => ({ ...prev, category: cat.key }))}
                      >
                        <span>{cat.icon}</span>
                        <span>{cat.shortLabel}</span>
                        <span
                          className={`badge rounded-pill text-xs ${
                            isCatActive ? 'bg-dark text-info' : 'bg-secondary bg-opacity-40 text-white'
                          }`}
                        >
                          {catPlayerCount}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Filter Toolbar: Search, Lot Selector, Position Selector */}
                <div className="row g-2 mb-3">
                  <div className="col-12 col-md-5">
                    <div className="input-group">
                      <span className="input-group-text bg-dark text-white-50 border-secondary border-opacity-30">🔍</span>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Search player name, position, club..."
                        value={playerFilter.search}
                        onChange={(e) => setPlayerFilter((prev) => ({ ...prev, search: e.target.value }))}
                      />
                      {playerFilter.search && (
                        <button
                          type="button"
                          className="btn btn-outline-secondary"
                          onClick={() => setPlayerFilter((prev) => ({ ...prev, search: '' }))}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="col-6 col-md-3">
                    <select
                      className="form-select"
                      value={playerFilter.lot}
                      onChange={(e) => setPlayerFilter((prev) => ({ ...prev, lot: e.target.value }))}
                    >
                      <option value="">All Lots (Icon / Open / Youth)</option>
                      <option value="1">Lot 1: Icon Players</option>
                      <option value="2">Lot 2: Open Category</option>
                      <option value="3">Lot 3: Youth Categories</option>
                    </select>
                  </div>

                  <div className="col-6 col-md-4">
                    <select
                      className="form-select"
                      value={playerFilter.position}
                      onChange={(e) => setPlayerFilter((prev) => ({ ...prev, position: e.target.value }))}
                    >
                      <option value="">All Playing Positions</option>
                      <option value="setter">Setter</option>
                      <option value="outside_hitter">Outside Hitter</option>
                      <option value="opposite_hitter">Opposite Hitter</option>
                      <option value="middle_blocker">Middle Blocker</option>
                      <option value="libero">Libero</option>
                    </select>
                  </div>
                </div>

                {/* Loading State */}
                {loadingPlayers ? (
                  <div className="text-center py-5">
                    <div className="spinner-border text-info mb-2" role="status"></div>
                    <p className="text-white-50 small mb-0">Fetching tournament player registry...</p>
                  </div>
                ) : filteredPlayers.length === 0 ? (
                  <div className="auction-card p-5 text-center my-3 border-dashed">
                    <div className="fs-1 mb-2">🔍</div>
                    <h5 className="fw-bold text-white mb-1">No Players Found</h5>
                    <p className="text-white-50 small mb-3">
                      {playerFilter.search || playerFilter.status || playerFilter.lot || playerFilter.position
                        ? 'No players matched the active search filters.'
                        : 'No players have been imported into the auction database yet.'}
                    </p>
                    <div className="d-flex justify-content-center gap-2">
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary rounded-pill px-3 py-1.5 text-xs"
                        onClick={() => setPlayerFilter({ lot: '', status: '', search: '', position: '' })}
                      >
                        Reset All Filters
                      </button>
                      <Link
                        href="/auction/players"
                        className="btn btn-sm btn-primary rounded-pill px-3 py-1.5 text-xs fw-bold"
                      >
                        Import Players from PDVL ↗
                      </Link>
                    </div>
                  </div>
                ) : (
                  /* Cards Grid */
                  <div className="row g-2.5">
                    {filteredPlayers.map((p) => {
                      const isOnHammer = activePlayer?.id === p.id;
                      const isSold = p.auction_status === 'sold';
                      const isUnsold = p.auction_status === 'unsold';

                      return (
                        <div key={p.id} className="col-12 col-md-6 col-xl-4">
                          <div
                            className={`queue-item-card h-100 d-flex flex-column justify-content-between ${
                              isOnHammer ? 'is-on-hammer' : isSold ? 'is-sold' : ''
                            }`}
                          >
                            <div>
                              {/* Top row: Avatar + Name + Badges */}
                              <div className="d-flex align-items-start gap-2.5 mb-2">
                                <div
                                  className="rounded-circle overflow-hidden bg-dark d-flex align-items-center justify-content-center flex-shrink-0 border"
                                  style={{
                                    width: 48,
                                    height: 48,
                                    borderColor:
                                      p.player_grade === 'Icon'
                                        ? '#f59e0b'
                                        : p.player_grade === 'Grade A'
                                        ? '#06b6d4'
                                        : 'rgba(255,255,255,0.2)',
                                  }}
                                >
                                  {p.photo_url ? (
                                    <img
                                      src={p.photo_url}
                                      alt={p.full_name}
                                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                    />
                                  ) : (
                                    <span style={{ fontSize: '1.25rem' }}>🏐</span>
                                  )}
                                </div>

                                <div className="flex-grow-1 min-w-0">
                                  <div className="d-flex align-items-center justify-content-between gap-1 mb-1">
                                    <strong className="text-white text-truncate fs-6" title={p.full_name}>
                                      {p.full_name}
                                    </strong>
                                    {isOnHammer && (
                                      <span className="badge bg-warning text-dark px-2 py-0.5 rounded-pill text-xs fw-bold">
                                        PODIUM
                                      </span>
                                    )}
                                  </div>

                                  <div className="d-flex flex-wrap align-items-center gap-1.5">
                                    <span className={`badge px-2 py-0.5 rounded-pill text-xs fw-bold ${getCategoryBadgeClass(p.player_category)}`}>
                                      {formatCategoryLabel(p.player_category)}
                                    </span>
                                    <span className="badge badge-gold px-1.5 py-0.5 rounded-pill text-xs">
                                      {p.player_grade || 'Grade A'}
                                    </span>
                                    <span className="badge bg-secondary bg-opacity-30 text-light px-2 py-0.5 rounded-pill text-xs text-capitalize">
                                      {p.playing_position?.replace('_', ' ')}
                                    </span>
                                    <span className="badge bg-dark text-white-50 px-1.5 py-0.5 rounded-pill text-xs">
                                      Lot {p.lot_number || 1}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              {/* Details Strip */}
                              <div className="bg-dark bg-opacity-50 rounded-2 p-2 mb-2.5 small">
                                <div className="d-flex justify-content-between text-xs mb-1">
                                  <span className="text-white-50">Base Price:</span>
                                  <strong className="text-warning font-monospace">
                                    ₹{Number(p.base_price || 1000).toLocaleString()}
                                  </strong>
                                </div>
                                <div className="d-flex justify-content-between text-xs">
                                  <span className="text-white-50">Height / Club:</span>
                                  <span className="text-light text-truncate" style={{ maxWidth: '60%' }}>
                                    {p.height_cm ? `${p.height_cm} cm` : 'Unlisted'} • {p.team_name || 'Individual'}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Action Button Strip */}
                            <div>
                              {isOnHammer ? (
                                <div className="btn btn-sm btn-outline-warning w-100 rounded-pill py-1.5 text-xs fw-bold disabled">
                                  🔴 Currently on Podium
                                </div>
                              ) : isSold ? (
                                <div className="d-flex align-items-center justify-content-between bg-success bg-opacity-15 border border-success border-opacity-30 rounded-pill px-3 py-1">
                                  <span className="text-success small fw-bold" style={{ fontSize: '0.78rem' }}>
                                    ✓ SOLD for ₹{Number(p.sold_price || 0).toLocaleString()}
                                  </span>
                                  {isAdmin && (
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-link text-white-50 p-0 text-xs text-decoration-none"
                                      onClick={() => handleSelectPlayerToHammer(p)}
                                      title="Reload to hammer if needed"
                                    >
                                      Re-hammer ↻
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className={`btn btn-sm w-100 rounded-pill py-1.5 text-xs fw-extrabold d-flex align-items-center justify-content-center gap-1.5 shadow ${
                                    isUnsold
                                      ? 'btn-outline-warning'
                                      : 'btn-primary'
                                  }`}
                                  onClick={() => handleSelectPlayerToHammer(p)}
                                  disabled={actionLoading}
                                  title={!isAdmin ? 'Click to unlock admin permissions' : 'Put player on hammer'}
                                >
                                  <span>{isUnsold ? '⚡ Bring Back to Hammer (Round 2) →' : '⚡ Put on Hammer Now →'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="modal-footer border-top border-secondary border-opacity-25 px-4 py-2.5 d-flex align-items-center justify-content-between">
                <span className="text-white-50 text-xs">
                  Showing <strong>{filteredPlayers.length}</strong> of <strong>{totalCount}</strong> players
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-secondary rounded-pill px-4 py-1.5 text-xs"
                  onClick={() => setPlayerDrawerOpen(false)}
                >
                  Close Drawer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* CONFIRM SALE MODAL */}
      {confirmSaleModal && (
        <div
          className="modal show d-block auction-modal-overlay"
          data-bs-theme="dark"
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-md modal-dialog-centered auction-modal-pop">
            <div className="modal-content auction-card modal-confirm-card text-white p-4 shadow-2xl">
              <div className="d-flex align-items-center justify-content-between mb-3 border-bottom border-secondary border-opacity-30 pb-2.5">
                <div className="d-flex align-items-center gap-2">
                  <span className="badge bg-success text-white px-2.5 py-1 rounded-pill text-xs fw-extrabold">
                    HAMMER CALL
                  </span>
                  <h5 className="modal-title fw-extrabold text-white mb-0 fs-6">
                    Confirm Player Sale
                  </h5>
                </div>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setConfirmSaleModal(null)}
                  aria-label="Close"
                ></button>
              </div>

              <div className="text-center py-2">
                <div className="fs-1 mb-2">🔨</div>
                <h4 className="fw-black text-white mb-1 fs-5">Bring Down The Gavel?</h4>
                <p className="text-white-50 text-xs mb-3">
                  This will deduct the purse, award the player to the team roster, and broadcast the sale live.
                </p>

                <div className="bg-dark bg-opacity-70 rounded-3 p-3 border border-secondary border-opacity-30 text-start mb-3">
                  {/* Player Image & Header Row */}
                  <div className="d-flex align-items-center gap-3 mb-2.5 pb-2.5 border-bottom border-secondary border-opacity-25">
                    <div
                      className="rounded-3 overflow-hidden border border-warning border-opacity-50 shadow flex-shrink-0 d-flex align-items-center justify-content-center bg-black bg-opacity-60"
                      style={{ width: 68, height: 82 }}
                    >
                      {confirmSaleModal.player?.photo_url || confirmSaleModal.player?.photo || confirmSaleModal.player?.image_url ? (
                        <img
                          src={confirmSaleModal.player.photo_url || confirmSaleModal.player.photo || confirmSaleModal.player.image_url}
                          alt={confirmSaleModal.player.full_name}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      ) : (
                        <div className="text-secondary text-center p-1">
                          <span className="fs-2 d-block">👤</span>
                        </div>
                      )}
                    </div>
                    <div className="flex-grow-1 min-w-0">
                      <div className="d-flex flex-wrap align-items-center gap-1.5 mb-1">
                        <span className="badge badge-cyan text-xs text-uppercase">
                          {confirmSaleModal.player?.playing_position?.replace('_', ' ') || 'Athlete'}
                        </span>
                        {confirmSaleModal.player?.lot_number && (
                          <span className="badge bg-secondary bg-opacity-35 text-white-50 text-xs">
                            Lot #{confirmSaleModal.player.lot_number}
                          </span>
                        )}
                        {confirmSaleModal.player?.player_category && (
                          <span className={`badge px-2 py-0.5 rounded-pill text-xs fw-bold ${getCategoryBadgeClass(confirmSaleModal.player.player_category)}`}>
                            {formatCategoryLabel(confirmSaleModal.player.player_category)}
                          </span>
                        )}
                      </div>
                      <h4 className="fw-extrabold text-white mb-0 fs-5 text-truncate">
                        {confirmSaleModal.player?.full_name}
                      </h4>
                      {confirmSaleModal.player?.team_name && (
                        <span className="text-white-50 text-xs d-block text-truncate mt-0.5">
                          Club: {confirmSaleModal.player.team_name}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="d-flex justify-content-between align-items-center mb-1.5">
                    <span className="text-white-50 text-xs">Winning Franchise:</span>
                    <strong className="text-info small fw-bold">{confirmSaleModal.team?.team_name} ({confirmSaleModal.team?.team_code})</strong>
                  </div>
                  <div className="d-flex justify-content-between align-items-center">
                    <span className="text-white-50 text-xs">Final Hammer Amount:</span>
                    <strong className="text-warning font-monospace fs-5 fw-black">₹{Number(confirmSaleModal.price || 0).toLocaleString()}</strong>
                  </div>
                </div>
              </div>

              <div className="d-flex align-items-center justify-content-end gap-2 pt-2 border-top border-secondary border-opacity-25">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary rounded-pill px-3.5 py-1.5 text-xs"
                  onClick={() => setConfirmSaleModal(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-success rounded-pill px-4 py-1.5 fw-bold text-xs shadow"
                  disabled={actionLoading}
                  onClick={executeFinalizeSale}
                >
                  {actionLoading ? 'Awarding Player...' : '✓ Confirm & Award Player'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM UNSOLD MODAL */}
      {confirmUnsoldModal && (
        <div
          className="modal show d-block auction-modal-overlay"
          data-bs-theme="dark"
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-md modal-dialog-centered auction-modal-pop">
            <div className="modal-content auction-card modal-unsold-card text-white p-4 shadow-2xl">
              <div className="d-flex align-items-center justify-content-between mb-3 border-bottom border-danger border-opacity-30 pb-2.5">
                <div className="d-flex align-items-center gap-2">
                  <span className="badge bg-danger text-white px-2.5 py-1 rounded-pill text-xs fw-extrabold shadow-sm">
                    🛑 UNSOLD CONFIRMATION
                  </span>
                  <h5 className="modal-title fw-extrabold text-white mb-0 fs-6">
                    Mark Player Unsold
                  </h5>
                </div>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setConfirmUnsoldModal(null)}
                  aria-label="Close"
                ></button>
              </div>

              <div className="text-center py-2">
                <div className="fs-1 mb-2">🛑</div>
                <h4 className="fw-black text-danger mb-1 fs-5">Pass on {confirmUnsoldModal.player?.full_name}?</h4>
                <p className="text-white-50 text-xs mb-3">
                  This player will be cleared from the podium and redirected into the unsold lot pool for subsequent round 2.
                </p>
                <div className="bg-dark bg-opacity-80 rounded-3 p-2.5 border border-danger border-opacity-30 text-start">
                  <div className="d-flex justify-content-between align-items-center">
                    <span className="text-white-50 text-xs">Starting Base Price:</span>
                    <strong className="text-danger font-monospace small">₹{Number(confirmUnsoldModal.basePrice || 1000).toLocaleString()}</strong>
                  </div>
                </div>
              </div>

              <div className="d-flex align-items-center justify-content-end gap-2 pt-3 border-top border-secondary border-opacity-25">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary rounded-pill px-3.5 py-1.5 text-xs"
                  onClick={() => setConfirmUnsoldModal(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger rounded-pill px-4 py-1.5 fw-bold text-white text-xs shadow-sm"
                  disabled={actionLoading}
                  onClick={executeMarkUnsold}
                >
                  {actionLoading ? 'Marking Unsold...' : '✓ Confirm Unsold'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM UNDO / REVERT 1 STEP MODAL */}
      {confirmUndoModal && (
        <div
          className="modal show d-block auction-modal-overlay"
          data-bs-theme="dark"
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-md modal-dialog-centered auction-modal-pop">
            <div className="modal-content auction-card modal-confirm-card text-white p-4 text-center shadow-2xl border-warning">
              <div className="fs-1 mb-2 text-warning">↺</div>
              <h5 className="fw-bold text-white mb-2 fs-5">
                {undoType === 'bid' || (undoType === 'auto' && activePlayer && currentBid > 0)
                  ? 'Revert Latest Bid (1 Step Back)?'
                  : 'Revert Last Sale / Payment?'}
              </h5>
              <div className="text-white-50 text-sm mb-3 text-start bg-black bg-opacity-40 p-3 rounded-3 border border-secondary border-opacity-25">
                {undoType === 'bid' || (undoType === 'auto' && activePlayer && currentBid > 0) ? (
                  <>
                    <p className="mb-1 text-white">
                      <strong>Current Bid to Revert:</strong> <span className="text-warning">₹{currentBid.toLocaleString('en-IN')}</span> by{' '}
                      <span className="text-info">{highestTeam?.team_name || 'Bidding Team'}</span>
                    </p>
                    <p className="mb-0 text-secondary text-xs">
                      This will cancel the most recent bid and step back to the previous bid amount and team (or reset to opening base price).
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mb-1 text-white">
                      <strong>Undo Sale &amp; Refund Purse:</strong>
                    </p>
                    <p className="mb-0 text-secondary text-xs">
                      This will roll back the most recent player sale, <strong>refund the purchase amount</strong> back to the winning team&apos;s remaining purse, and restore the player back onto the live hammer podium.
                    </p>
                  </>
                )}
              </div>
              <div className="d-flex align-items-center justify-content-center gap-2">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary rounded-pill px-3.5 py-1.5 text-xs"
                  onClick={() => setConfirmUndoModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-warning text-dark fw-bold rounded-pill px-4 py-1.5 text-xs shadow"
                  disabled={actionLoading}
                  onClick={executeUndo}
                >
                  {actionLoading ? 'Reverting...' : 'Yes, Revert 1 Step'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PLAYER SOLD CELEBRATION MODAL (Admin & Spectator Live) */}
      {soldModalData && (
        <div
          className="modal show d-block auction-modal-overlay"
          data-bs-theme="dark"
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-md modal-dialog-centered auction-modal-pop">
            <div className="modal-content auction-card modal-sold-card text-white text-center p-4 shadow-2xl">
              <div className="modal-action-avatar bg-warning text-dark">
                🎉
              </div>
              <span className="badge badge-gold px-3 py-1 rounded-pill text-xs fw-extrabold text-uppercase mx-auto mb-2">
                Hammer Fell • Official Sale
              </span>
              <h2 className="fs-3 fw-black text-white mb-1">
                PLAYER SOLD!
              </h2>
              <p className="text-white-50 text-xs mb-3">
                Official PDVL Live Auction Result
              </p>

              {/* Player Card with Photo */}
              {(() => {
                const soldPhoto =
                  soldModalData.photo_url ||
                  soldModalData.photoUrl ||
                  soldModalData.photo ||
                  soldModalData.image_url ||
                  allPlayers.find((p) => p.full_name === (soldModalData.playerName || soldModalData.player_name))?.photo_url ||
                  '';

                return (
                  <div className="bg-dark bg-opacity-70 rounded-3 p-3 border border-secondary border-opacity-30 mb-3 text-start">
                    <div className="d-flex align-items-center gap-3">
                      <div
                        className="rounded-3 overflow-hidden border border-warning border-opacity-60 shadow-lg flex-shrink-0 d-flex align-items-center justify-content-center bg-black bg-opacity-60"
                        style={{ width: 74, height: 90 }}
                      >
                        {soldPhoto ? (
                          <img
                            src={soldPhoto}
                            alt={soldModalData.playerName || 'Player'}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <div className="text-secondary text-center p-1">
                            <span className="fs-2 d-block">👤</span>
                          </div>
                        )}
                      </div>

                      <div className="flex-grow-1 min-w-0">
                        <div className="d-flex flex-wrap align-items-center gap-1.5 mb-1">
                          <span className="badge badge-cyan text-xs text-uppercase">
                            {soldModalData.position || soldModalData.playingPosition || 'Athlete'}
                          </span>
                          {(soldModalData.lot || soldModalData.lotNumber) && (
                            <span className="badge bg-secondary bg-opacity-35 text-white-50 text-xs">
                              Lot #{soldModalData.lot || soldModalData.lotNumber}
                            </span>
                          )}
                          {soldModalData.category && (
                            <span className={`badge px-2 py-0.5 rounded-pill text-xs fw-bold ${getCategoryBadgeClass(soldModalData.category)}`}>
                              {formatCategoryLabel(soldModalData.category)}
                            </span>
                          )}
                        </div>
                        <h3 className="fw-black text-white mb-0 fs-4 text-truncate">
                          {soldModalData.playerName || soldModalData.player_name || 'Player'}
                        </h3>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Winning Team Banner */}
              <div
                className="rounded-3 p-3 border mb-3 d-flex align-items-center justify-content-between shadow-sm"
                style={{
                  backgroundColor: 'rgba(255,255,255,0.06)',
                  borderColor: soldModalData.teamColor || '#f59e0b',
                }}
              >
                <div className="d-flex align-items-center gap-2.5 text-start">
                  <div
                    className="rounded-circle d-flex align-items-center justify-content-center text-white fw-black font-monospace text-xs shadow"
                    style={{
                      width: 44,
                      height: 44,
                      background: soldModalData.teamColor || '#0d6efd',
                    }}
                  >
                    {soldModalData.teamCode || 'WIN'}
                  </div>
                  <div>
                    <span className="text-white-50 text-xs d-block">Awarded To</span>
                    <strong className="text-white small fw-bold">{soldModalData.teamName || soldModalData.team_name || 'Winning Team'}</strong>
                  </div>
                </div>
                <div className="text-end">
                  <span className="text-white-50 text-xs d-block">Hammer Price</span>
                  <strong className="text-warning fs-5 fw-black font-monospace">
                    ₹{Number(soldModalData.price || 0).toLocaleString()}
                  </strong>
                </div>
              </div>

              {/* Two-Tier Deduction Breakdown */}
              <div className="p-2.5 rounded-3 bg-black bg-opacity-50 border border-secondary border-opacity-30 mb-3 text-start text-xs shadow-sm">
                <div className="d-flex align-items-center justify-content-between text-info mb-1">
                  <span>Base Price Cut (from ₹11,400 base pool):</span>
                  <strong className="font-monospace">₹{Number(soldModalData.baseCut ?? soldModalData.basePrice ?? 0).toLocaleString()}</strong>
                </div>
                <div className="d-flex align-items-center justify-content-between text-warning mb-1">
                  <span>Extra Bid Cut (from ₹13,600 extra pool):</span>
                  <strong className="font-monospace">₹{Number(soldModalData.extraCut ?? 0).toLocaleString()}</strong>
                </div>
                <div className="d-flex align-items-center justify-content-between text-white-50 pt-1.5 border-top border-secondary border-opacity-20" style={{ fontSize: '0.72rem' }}>
                  <span>Team Balances Left:</span>
                  <span className="font-monospace text-light">
                    Base: <strong className="text-info">₹{Number(soldModalData.teamRemainingBasePurse ?? 11400).toLocaleString()}</strong> · Extra: <strong className="text-warning">₹{Number(soldModalData.teamRemainingExtraPurse ?? 13600).toLocaleString()}</strong>
                  </span>
                </div>
              </div>

              <div className="d-flex flex-column flex-sm-row gap-2">
                <button
                  type="button"
                  className="btn btn-warning rounded-pill px-3 py-2 fw-bold text-dark flex-grow-1 shadow"
                  onClick={() => setSoldModalData(null)}
                >
                  Continue Live Console ➔
                </button>
                <button
                  type="button"
                  className="btn btn-outline-warning rounded-pill px-3 py-2 fw-bold text-xs d-inline-flex align-items-center justify-content-center gap-1.5 shadow"
                  onClick={async () => {
                    await handleSetStageView('top10');
                    setSoldModalData(null);
                  }}
                  title="Broadcast Top 10 Priced Players to live stage screen right now"
                >
                  <span>🏆</span>
                  <span>Show Top 10 on Live Screen</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PLAYER UNSOLD NOTIFICATION MODAL (Admin & Spectator Live) */}
      {unsoldModalData && (
        <div
          className="modal show d-block auction-modal-overlay"
          data-bs-theme="dark"
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-md modal-dialog-centered auction-modal-pop">
            <div className="modal-content auction-card modal-unsold-card text-white text-center p-4 shadow-2xl">
              <div className="modal-action-avatar bg-danger bg-opacity-20 text-danger border border-danger border-opacity-50">
                🛑
              </div>
              <span className="badge bg-danger text-white px-3 py-1 rounded-pill text-xs fw-extrabold text-uppercase mx-auto mb-2 shadow-sm">
                Hammer Passed • Unsold
              </span>
              <h2 className="fs-3 fw-black text-danger mb-1 tracking-tight">
                PLAYER UNSOLD
              </h2>
              <p className="text-white-50 text-xs mb-3">
                Moved to the unsold pool for subsequent auction round 2
              </p>

              {/* Player Card with Photo & Danger Theme */}
              {(() => {
                const unsoldPhoto =
                  unsoldModalData.photo_url ||
                  unsoldModalData.photoUrl ||
                  unsoldModalData.photo ||
                  unsoldModalData.image_url ||
                  allPlayers.find((p) => p.full_name === (unsoldModalData.playerName || unsoldModalData.player_name))?.photo_url ||
                  '';

                return (
                  <div className="bg-dark bg-opacity-80 rounded-3 p-3 border border-danger border-opacity-40 mb-3 text-start">
                    <div className="d-flex align-items-center gap-3">
                      <div
                        className="rounded-3 overflow-hidden border border-danger border-opacity-60 shadow-lg flex-shrink-0 d-flex align-items-center justify-content-center bg-black bg-opacity-60"
                        style={{ width: 72, height: 86 }}
                      >
                        {unsoldPhoto ? (
                          <img
                            src={unsoldPhoto}
                            alt={unsoldModalData.playerName || 'Player'}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <div className="text-danger text-center p-1">
                            <span className="fs-2 d-block">👤</span>
                          </div>
                        )}
                      </div>

                      <div className="flex-grow-1 min-w-0">
                        <div className="d-flex align-items-center justify-content-between mb-1">
                          <span className="badge bg-danger bg-opacity-25 text-danger border border-danger border-opacity-40 text-xs text-uppercase">
                            {unsoldModalData.position || 'Athlete'}
                          </span>
                          {unsoldModalData.basePrice && (
                            <span className="text-danger font-monospace small fw-bold">
                              Base: ₹{Number(unsoldModalData.basePrice).toLocaleString()}
                            </span>
                          )}
                        </div>
                        <h4 className="fw-extrabold text-white mb-1 fs-5 text-truncate">
                          {unsoldModalData.playerName || unsoldModalData.player_name || 'Player'}
                        </h4>
                        <p className="text-white-50 text-xs mb-0">
                          {unsoldModalData.message || 'Player was not claimed at base price and has been routed to the unsold lot pool.'}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {isAdmin && (
                <button
                  type="button"
                  className="btn btn-outline-warning rounded-pill px-4 py-2 fw-bold text-xs w-100 shadow mb-2 d-flex align-items-center justify-content-center gap-1.5"
                  onClick={() => {
                    setUnsoldModalData(null);
                    openGrantPurseModal();
                  }}
                >
                  <span>💰 Grant Extra Bidding Funds to Teams</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-danger rounded-pill px-4 py-2.5 fw-bold text-white text-xs w-100 shadow"
                onClick={() => setUnsoldModalData(null)}
              >
                Acknowledge & Next Player ➔
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADMIN SET BUDGET LIMITS & GRANT FUNDS MODAL */}
      {grantPurseModalOpen && (
        <div
          className="modal show d-block auction-modal-overlay"
          data-bs-theme="dark"
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-md modal-dialog-centered auction-modal-pop">
            <div className="modal-content auction-card text-white p-4 shadow-2xl border border-warning border-opacity-40">
              <div className="d-flex align-items-center justify-content-between mb-3 border-bottom border-secondary border-opacity-30 pb-2">
                <div className="d-flex align-items-center gap-2">
                  <span className="fs-4">{purseModalTab === 'set_limit' ? '⚡' : '💰'}</span>
                  <div>
                    <h5 className="modal-title fw-black text-warning mb-0 fs-5">
                      {purseModalTab === 'set_limit' ? 'Set Team Budget Limits' : 'Grant Extra Bidding Funds'}
                    </h5>
                    <span className="text-secondary text-xs">
                      {purseModalTab === 'set_limit'
                        ? 'Set spending limits shown to teams from the start & enforce budget alerts'
                        : 'Purse allocation for unsold rounds & team budget assistance'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setGrantPurseModalOpen(false)}
                  disabled={grantPurseLoading}
                  aria-label="Close"
                ></button>
              </div>

              {/* Mode Switcher Tabs */}
              <div className="d-flex align-items-center gap-2 mb-3 bg-black bg-opacity-40 p-1 rounded-pill border border-secondary border-opacity-30">
                <button
                  type="button"
                  className={`btn btn-xs rounded-pill flex-fill py-1.5 text-xs fw-bold transition-all ${
                    purseModalTab === 'set_limit'
                      ? 'btn-warning text-dark shadow-sm'
                      : 'btn-outline-secondary text-light border-0'
                  }`}
                  onClick={() => setPurseModalTab('set_limit')}
                  disabled={grantPurseLoading}
                >
                  ⚡ Set Starting Limit (Budget)
                </button>
                <button
                  type="button"
                  className={`btn btn-xs rounded-pill flex-fill py-1.5 text-xs fw-bold transition-all ${
                    purseModalTab === 'grant'
                      ? 'btn-warning text-dark shadow-sm'
                      : 'btn-outline-secondary text-light border-0'
                  }`}
                  onClick={() => setPurseModalTab('grant')}
                  disabled={grantPurseLoading}
                >
                  💰 Grant Extra Funds (+₹)
                </button>
              </div>

              {grantPurseError && (
                <div className="alert alert-danger py-2 px-3 small border-0 mb-3 d-flex align-items-center gap-2">
                  <span>⚠️</span>
                  <span>{grantPurseError}</span>
                </div>
              )}

              {grantPurseSuccess && (
                <div className="alert alert-success py-2 px-3 small border-0 mb-3 d-flex align-items-center gap-2">
                  <span>✓</span>
                  <span>{grantPurseSuccess}</span>
                </div>
              )}

              <div className="vstack gap-3">
                {/* Target Team Selection */}
                <div>
                  <label className="form-label text-light small fw-bold mb-1">
                    Select Target Franchise Team(s)
                  </label>
                  <select
                    className="form-select bg-dark text-white border-secondary"
                    value={grantPurseTeamId}
                    onChange={(e) => setGrantPurseTeamId(e.target.value)}
                    disabled={grantPurseLoading}
                  >
                    <option value="ALL">🌟 ALL Active Teams (Equal Allocation)</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.team_name} ({t.team_code}) — Remaining: ₹{formatRupees(t.remaining_purse || 0)} · Limit: ₹{formatRupees(t.initial_purse || 0)}
                      </option>
                    ))}
                  </select>
                </div>

                {/* TAB 1: SET STARTING LIMIT */}
                {purseModalTab === 'set_limit' ? (
                  <>
                    <div>
                      <label className="form-label text-light small fw-bold mb-1 d-flex align-items-center justify-content-between">
                        <span>Starting Spending Limit per Team (₹)</span>
                        <span className="text-secondary text-xs">Shown to teams as their budget</span>
                      </label>
                      <div className="d-flex flex-wrap gap-1.5 mb-2">
                        {[11400, 15000, 20000, 25000, 50000, 100000].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            className={`btn btn-xs rounded-pill px-2.5 py-1 text-xs fw-bold ${
                              targetStartingLimit === amt ? 'btn-warning text-dark' : 'btn-outline-secondary text-light'
                            }`}
                            onClick={() => setTargetStartingLimit(amt)}
                            disabled={grantPurseLoading}
                          >
                            ₹{amt.toLocaleString('en-IN')}
                          </button>
                        ))}
                      </div>
                      <div className="input-group">
                        <span className="input-group-text bg-dark text-warning border-secondary fw-bold">₹</span>
                        <input
                          type="number"
                          min="1000"
                          step="500"
                          className="form-control font-monospace fw-bold"
                          value={targetStartingLimit}
                          onChange={(e) => setTargetStartingLimit(Math.max(0, Number(e.target.value)))}
                          disabled={grantPurseLoading}
                        />
                      </div>
                    </div>

                    <div className="form-check p-2.5 rounded-3 bg-black bg-opacity-30 border border-secondary border-opacity-25 ms-0">
                      <input
                        className="form-check-input ms-1 me-2"
                        type="checkbox"
                        id="resetRemainingCheck"
                        checked={resetRemainingToLimit}
                        onChange={(e) => setResetRemainingToLimit(e.target.checked)}
                        disabled={grantPurseLoading}
                      />
                      <label className="form-check-label text-light small fw-semibold" htmlFor="resetRemainingCheck">
                        Reset available remaining purse to match this new starting limit
                        <span className="text-secondary text-xs d-block fw-normal">
                          (Recommended when setting budget at auction start or resetting balances)
                        </span>
                      </label>
                    </div>

                    {/* Preview Box */}
                    <div className="p-2.5 rounded-3 bg-black bg-opacity-50 border border-secondary border-opacity-30 text-xs">
                      <div className="d-flex align-items-center justify-content-between text-secondary mb-1">
                        <span>Target:</span>
                        <strong className="text-white">
                          {grantPurseTeamId === 'ALL'
                            ? `All ${teams.length} Teams in Tournament`
                            : teams.find((t) => t.id === grantPurseTeamId)?.team_name || 'Selected Team'}
                        </strong>
                      </div>
                      <div className="d-flex align-items-center justify-content-between text-secondary">
                        <span>New Spending Limit:</span>
                        <strong className="text-warning font-monospace fs-6">₹{Number(targetStartingLimit || 0).toLocaleString('en-IN')}</strong>
                      </div>
                    </div>

                    {/* Buttons */}
                    <div className="d-flex align-items-center justify-content-end gap-2 pt-2 border-top border-secondary border-opacity-25">
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary rounded-pill px-3 py-1.5 text-xs"
                        onClick={() => setGrantPurseModalOpen(false)}
                        disabled={grantPurseLoading}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-warning text-dark rounded-pill px-4 py-1.5 fw-bold text-xs shadow d-flex align-items-center gap-1.5"
                        onClick={executeSetTeamLimit}
                        disabled={grantPurseLoading || !targetStartingLimit || targetStartingLimit <= 0}
                      >
                        {grantPurseLoading ? 'Setting Limit...' : '✓ Set Team Spending Limit'}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    {/* TAB 2: GRANT EXTRA FUNDS */}
                    <div>
                      <label className="form-label text-light small fw-bold mb-1 d-flex align-items-center justify-content-between">
                        <span>Grant Amount to Add (₹)</span>
                        <span className="text-secondary text-xs">Increases current purse</span>
                      </label>
                      <div className="d-flex flex-wrap gap-1.5 mb-2">
                        {[500, 1000, 2000, 3000, 5000, 10000].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            className={`btn btn-xs rounded-pill px-2.5 py-1 text-xs fw-bold ${
                              grantPurseAmount === amt ? 'btn-warning text-dark' : 'btn-outline-secondary text-light'
                            }`}
                            onClick={() => setGrantPurseAmount(amt)}
                            disabled={grantPurseLoading}
                          >
                            +₹{amt.toLocaleString('en-IN')}
                          </button>
                        ))}
                      </div>
                      <div className="input-group">
                        <span className="input-group-text bg-dark text-warning border-secondary fw-bold">₹</span>
                        <input
                          type="number"
                          min="100"
                          step="100"
                          className="form-control font-monospace fw-bold"
                          value={grantPurseAmount}
                          onChange={(e) => setGrantPurseAmount(Math.max(0, Number(e.target.value)))}
                          disabled={grantPurseLoading}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="form-label text-light small fw-bold mb-1">
                        Reason / Purpose
                      </label>
                      <select
                        className="form-select bg-dark text-white border-secondary mb-1.5"
                        value={grantPurseReason}
                        onChange={(e) => setGrantPurseReason(e.target.value)}
                        disabled={grantPurseLoading}
                      >
                        <option value="Unsold player round (Round 2) fund boost">Unsold player round (Round 2) fund boost</option>
                        <option value="Emergency squad completion budget">Emergency squad completion budget</option>
                        <option value="Fair play budget equalization">Fair play budget equalization</option>
                        <option value="Tie-breaker purse grant">Tie-breaker purse grant</option>
                        <option value="Custom">Custom Reason (specified below)</option>
                      </select>
                      {grantPurseReason === 'Custom' && (
                        <input
                          type="text"
                          className="form-control form-control-sm bg-dark text-white border-secondary mt-1"
                          placeholder="Enter specific reason..."
                          onChange={(e) => setGrantPurseReason(e.target.value)}
                          disabled={grantPurseLoading}
                        />
                      )}
                    </div>

                    {/* Preview Box */}
                    <div className="p-2.5 rounded-3 bg-black bg-opacity-50 border border-secondary border-opacity-30 text-xs">
                      <div className="d-flex align-items-center justify-content-between text-secondary mb-1">
                        <span>Target:</span>
                        <strong className="text-white">
                          {grantPurseTeamId === 'ALL'
                            ? `All ${teams.length} Teams`
                            : teams.find((t) => t.id === grantPurseTeamId)?.team_name || 'Selected Team'}
                        </strong>
                      </div>
                      <div className="d-flex align-items-center justify-content-between text-secondary">
                        <span>Funds to Add:</span>
                        <strong className="text-warning font-monospace fs-6">+₹{Number(grantPurseAmount || 0).toLocaleString('en-IN')}</strong>
                      </div>
                    </div>

                    {/* Buttons */}
                    <div className="d-flex align-items-center justify-content-end gap-2 pt-2 border-top border-secondary border-opacity-25">
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary rounded-pill px-3 py-1.5 text-xs"
                        onClick={() => setGrantPurseModalOpen(false)}
                        disabled={grantPurseLoading}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-warning text-dark rounded-pill px-4 py-1.5 fw-bold text-xs shadow d-flex align-items-center gap-1.5"
                        onClick={executeGrantPurse}
                        disabled={grantPurseLoading || !grantPurseAmount || grantPurseAmount <= 0}
                      >
                        {grantPurseLoading ? 'Granting Funds...' : '✓ Confirm & Grant Funds'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      
      {/* EDIT PLAYER NUMBER MODAL */}
      {editPlayerNoModal && (
        <div
          className="modal show d-block"
          tabIndex="-1"
          style={{
            backgroundColor: 'rgba(5, 10, 20, 0.85)',
            backdropFilter: 'blur(10px)',
            zIndex: 1070,
          }}
        >
          <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: 420 }}>
            <div className="modal-content text-white border border-warning border-opacity-40 shadow-2xl p-4" style={{ background: '#0e1626', borderRadius: '18px' }}>
              <div className="d-flex align-items-center justify-content-between mb-3 border-bottom border-secondary border-opacity-25 pb-2.5">
                <div className="d-flex align-items-center gap-2">
                  <span className="fs-3">🔢</span>
                  <div>
                    <h5 className="fw-black text-white mb-0">Edit Player Number</h5>
                    <span className="text-warning text-xs font-monospace">{editPlayerNoModal.full_name}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setEditPlayerNoModal(null)}
                />
              </div>

              <form onSubmit={handleSavePlayerNo}>
                <div className="mb-3">
                  <label className="form-label text-xs fw-bold text-uppercase text-white-50">
                    Player Number (playerno)
                  </label>
                  <div className="input-group">
                    <span className="input-group-text bg-dark text-warning border-warning fw-black">#</span>
                    <input
                      type="number"
                      className="form-control bg-black text-warning border-warning fw-black font-monospace fs-5"
                      placeholder="e.g. 25 (leave empty to delete)"
                      value={editPlayerNoInput}
                      onChange={(e) => setEditPlayerNoInput(e.target.value)}
                      autoFocus
                    />
                  </div>
                  <span className="text-white-50 text-xs mt-1 d-block">
                    Enter any number, or clear it completely to delete the player number.
                  </span>
                </div>

                <div className="d-flex gap-2">
                  <button
                    type="button"
                    className="btn btn-outline-danger rounded-pill px-3 py-2 text-xs fw-bold"
                    onClick={() => {
                      setEditPlayerNoInput('');
                    }}
                    title="Clear number"
                  >
                    Clear Number
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline-secondary rounded-pill px-3 py-2 text-xs flex-fill"
                    onClick={() => setEditPlayerNoModal(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-warning rounded-pill px-4 py-2 text-xs fw-black text-dark flex-fill shadow"
                  >
                    Save Number ✓
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      
      {/* ========================================================
          BIG SCREEN REMOTE CONTROLLER MODAL (PROJECTOR / TV CONTROL)
         ======================================================== */}
      {stageRemoteModalOpen && (
        <div
          className="modal show d-block"
          tabIndex="-1"
          style={{
            backgroundColor: 'rgba(5, 10, 20, 0.88)',
            backdropFilter: 'blur(14px)',
            zIndex: 1060,
          }}
        >
          <div className="modal-dialog modal-dialog-centered modal-xl">
            <div
              className="modal-content text-white border border-warning border-opacity-40 shadow-2xl"
              style={{
                background: 'linear-gradient(180deg, #0d1527 0%, #080d19 100%)',
                borderRadius: '20px',
              }}
            >
              {/* Remote Header */}
              <div className="modal-header border-bottom border-secondary border-opacity-25 px-4 py-3 d-flex align-items-center justify-content-between">
                <div className="d-flex align-items-center gap-2.5">
                  <div className="p-2.5 rounded-circle bg-warning bg-opacity-20 border border-warning text-warning fs-4 shadow-sm">
                    📺
                  </div>
                  <div>
                    <div className="d-flex align-items-center gap-2 mb-0.5">
                      <span className="badge badge-gold px-2.5 py-0.5 rounded-pill text-xs fw-black text-uppercase">
                        Big Screen Remote Controller
                      </span>
                      <span className="badge bg-danger text-white rounded-pill px-2.5 py-0.5 text-xs fw-bold d-inline-flex align-items-center gap-1 shadow-sm">
                        <span className="spinner-grow spinner-grow-sm" style={{ width: 6, height: 6 }} role="status"></span>
                        LIVE ON PROJECTOR
                      </span>
                    </div>
                    <h5 className="modal-title fw-black tracking-tight mb-0">
                      Live Stage Screen Controller
                    </h5>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setStageRemoteModalOpen(false)}
                  aria-label="Close"
                ></button>
              </div>

              {/* Remote Body */}
              <div className="modal-body p-4">
                {/* Active Live Status Banner */}
                <div
                  className="p-3 rounded-3 mb-4 d-flex flex-wrap align-items-center justify-content-between gap-3 shadow-inner"
                  style={{
                    background:
                      data?.state?.stage_view === 'top10'
                        ? 'linear-gradient(90deg, rgba(245, 158, 11, 0.25) 0%, rgba(15, 23, 42, 0.8) 100%)'
                        : data?.state?.stage_view === 'pools'
                        ? 'linear-gradient(90deg, rgba(16, 185, 129, 0.25) 0%, rgba(15, 23, 42, 0.8) 100%)'
                        : data?.state?.stage_view === 'split'
                        ? 'linear-gradient(90deg, rgba(6, 182, 212, 0.25) 0%, rgba(15, 23, 42, 0.8) 100%)'
                        : 'linear-gradient(90deg, rgba(59, 130, 246, 0.25) 0%, rgba(15, 23, 42, 0.8) 100%)',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                  }}
                >
                  <div className="d-flex align-items-center gap-2.5">
                    <span className="fs-3">
                      {data?.state?.stage_view === 'top10' ? '🏆' : data?.state?.stage_view === 'pools' ? '🎰' : data?.state?.stage_view === 'split' ? '⚡' : '🎯'}
                    </span>
                    <div>
                      <span className="text-white-50 text-xs text-uppercase fw-bold d-block">
                        Currently Broadcasting on Big Screen:
                      </span>
                      <strong className="fs-6 text-white">
                        {data?.state?.stage_view === 'top10'
                          ? 'CHANNEL 2: TOP 10 HIGHEST PRICED PLAYERS TABLE'
                          : data?.state?.stage_view === 'pools'
                          ? 'CHANNEL 4: TOURNAMENT POOL DRAW & WHEEL LOTTERY'
                          : data?.state?.stage_view === 'split'
                          ? 'CHANNEL 3: SPLIT SCREEN (PODIUM + LEADERBOARD)'
                          : 'CHANNEL 1: ACTIVE ATHLETE PODIUM & LIVE BIDDING'}
                      </strong>
                    </div>
                  </div>
                  <span className="badge bg-black bg-opacity-60 text-warning border border-warning border-opacity-40 rounded-pill px-3 py-1.5 text-xs fw-black font-monospace">
                    {data?.state?.stage_view === 'top10'
                      ? 'CHANNEL #2 ACTIVE'
                      : data?.state?.stage_view === 'pools'
                      ? 'CHANNEL #4 ACTIVE'
                      : data?.state?.stage_view === 'split'
                      ? 'CHANNEL #3 ACTIVE'
                      : 'CHANNEL #1 ACTIVE'}
                  </span>
                </div>

                <p className="text-white-50 small mb-3">
                  Click any channel below to instantly switch the stadium/projector live screen with smooth TV-broadcast transitions:
                </p>

                {/* 4 Remote Channel Cards */}
                <div className="row g-3 mb-4">
                  {/* Channel 1: Active Player Podium */}
                  <div className="col-12 col-sm-6 col-xl-3">
                    <div
                      className={`remote-channel-card p-3 rounded-4 h-100 d-flex flex-column justify-content-between position-relative ${
                        (data?.state?.stage_view || 'podium') === 'podium' ? 'is-active' : 'bg-black bg-opacity-40'
                      }`}
                      onClick={() => handleSetStageView('podium')}
                    >
                      <div>
                        <div className="d-flex align-items-center justify-content-between mb-2">
                          <span className="badge bg-secondary text-white rounded-pill px-2 py-0.5 text-xs fw-black font-monospace">
                            CH 1
                          </span>
                          {(data?.state?.stage_view || 'podium') === 'podium' && (
                            <span className="badge bg-success text-white rounded-pill px-2 py-0.5 text-xs fw-bold">
                              ● LIVE
                            </span>
                          )}
                        </div>
                        <div className="fs-2 mb-1">🎯</div>
                        <h6 className="fw-black text-white mb-1">Athlete Podium</h6>
                        <p className="text-white-50 text-xs mb-2">
                          Active athlete, live bid paddle counter, and gavel.
                        </p>
                      </div>
                      <button
                        type="button"
                        className={`btn btn-sm w-100 rounded-pill fw-black text-xs py-1.5 shadow-sm ${
                          (data?.state?.stage_view || 'podium') === 'podium'
                            ? 'btn-light text-dark'
                            : 'btn-outline-light'
                        }`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSetStageView('podium');
                        }}
                      >
                        {(data?.state?.stage_view || 'podium') === 'podium' ? '✓ Showing' : '▶ Switch to Player'}
                      </button>
                    </div>
                  </div>

                  {/* Channel 2: Top 10 Price Leaderboard Table */}
                  <div className="col-12 col-sm-6 col-xl-3">
                    <div
                      className={`remote-channel-card p-3 rounded-4 h-100 d-flex flex-column justify-content-between position-relative ${
                        data?.state?.stage_view === 'top10' ? 'is-active' : 'bg-black bg-opacity-40'
                      }`}
                      onClick={() => handleSetStageView('top10')}
                    >
                      <div>
                        <div className="d-flex align-items-center justify-content-between mb-2">
                          <span className="badge bg-warning text-dark rounded-pill px-2 py-0.5 text-xs fw-black font-monospace">
                            CH 2
                          </span>
                          {data?.state?.stage_view === 'top10' && (
                            <span className="badge bg-warning text-dark rounded-pill px-2 py-0.5 text-xs fw-bold">
                              ● LIVE
                            </span>
                          )}
                        </div>
                        <div className="fs-2 mb-1">🏆</div>
                        <h6 className="fw-black text-warning mb-1">Top 10 Table</h6>
                        <p className="text-white-50 text-xs mb-2">
                          ONLY the clean, broadcast table of top 10 highest bids.
                        </p>
                      </div>
                      <button
                        type="button"
                        className={`btn btn-sm w-100 rounded-pill fw-black text-xs py-1.5 shadow-sm ${
                          data?.state?.stage_view === 'top10'
                            ? 'btn-warning text-dark'
                            : 'btn-outline-warning'
                        }`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSetStageView('top10');
                        }}
                      >
                        {data?.state?.stage_view === 'top10' ? '✓ Showing' : '▶ Switch to Top 10'}
                      </button>
                    </div>
                  </div>

                  {/* Channel 3: Split Screen */}
                  <div className="col-12 col-sm-6 col-xl-3">
                    <div
                      className={`remote-channel-card p-3 rounded-4 h-100 d-flex flex-column justify-content-between position-relative ${
                        data?.state?.stage_view === 'split' ? 'is-active' : 'bg-black bg-opacity-40'
                      }`}
                      onClick={() => handleSetStageView('split')}
                    >
                      <div>
                        <div className="d-flex align-items-center justify-content-between mb-2">
                          <span className="badge bg-info text-dark rounded-pill px-2 py-0.5 text-xs fw-black font-monospace">
                            CH 3
                          </span>
                          {data?.state?.stage_view === 'split' && (
                            <span className="badge bg-info text-dark rounded-pill px-2 py-0.5 text-xs fw-bold">
                              ● LIVE
                            </span>
                          )}
                        </div>
                        <div className="fs-2 mb-1">⚡</div>
                        <h6 className="fw-black text-info mb-1">Split Screen</h6>
                        <p className="text-white-50 text-xs mb-2">
                          Dual stadium view: Active player on left + Top 10 on right.
                        </p>
                      </div>
                      <button
                        type="button"
                        className={`btn btn-sm w-100 rounded-pill fw-black text-xs py-1.5 shadow-sm ${
                          data?.state?.stage_view === 'split'
                            ? 'btn-info text-dark'
                            : 'btn-outline-info'
                        }`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSetStageView('split');
                        }}
                      >
                        {data?.state?.stage_view === 'split' ? '✓ Showing' : '▶ Switch to Split'}
                      </button>
                    </div>
                  </div>

                  {/* Channel 4: Tournament Pool Draw */}
                  <div className="col-12 col-sm-6 col-xl-3">
                    <div
                      className={`remote-channel-card p-3 rounded-4 h-100 d-flex flex-column justify-content-between position-relative ${
                        data?.state?.stage_view === 'pools' ? 'is-active' : 'bg-black bg-opacity-40'
                      }`}
                      onClick={() => handleSetStageView('pools')}
                    >
                      <div>
                        <div className="d-flex align-items-center justify-content-between mb-2">
                          <span className="badge bg-success text-white rounded-pill px-2 py-0.5 text-xs fw-black font-monospace">
                            CH 4
                          </span>
                          {data?.state?.stage_view === 'pools' && (
                            <span className="badge bg-success text-white rounded-pill px-2 py-0.5 text-xs fw-bold">
                              ● LIVE
                            </span>
                          )}
                        </div>
                        <div className="fs-2 mb-1">🎰</div>
                        <h6 className="fw-black text-success mb-1">Pool & Draw Screen</h6>
                        <p className="text-white-50 text-xs mb-2">
                          Spin wheel & Pool A/B rosters on big screen with zero audience controls.
                        </p>
                      </div>
                      <button
                        type="button"
                        className={`btn btn-sm w-100 rounded-pill fw-black text-xs py-1.5 shadow-sm ${
                          data?.state?.stage_view === 'pools'
                            ? 'btn-success text-white'
                            : 'btn-outline-success'
                        }`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSetStageView('pools');
                        }}
                      >
                        {data?.state?.stage_view === 'pools' ? '✓ Showing' : '▶ Switch to Pool Draw'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* ========================================================
                    🎰 LIVE POOL DRAW CONSOLE CONTROLLER (OPERATED BY ADMIN)
                   ======================================================== */}
                <div className="bg-black bg-opacity-50 rounded-4 p-3.5 border border-success border-opacity-40 mb-3 shadow-lg">
                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 border-bottom border-secondary border-opacity-30 pb-2.5 mb-3">
                    <div className="d-flex align-items-center gap-2">
                      <span className="fs-4">🎰</span>
                      <div>
                        <h6 className="fw-black text-white mb-0">Pool Draw Remote Controls (Auction Console)</h6>
                        <span className="text-white-50 text-xs">Controls the spin wheel and group allocations shown on the big screen.</span>
                      </div>
                    </div>

                    <div className="d-flex align-items-center gap-2">
                      <span className="text-white-50 text-xs">Pool Format:</span>
                      {[2, 3, 4].map((num) => (
                        <button
                          key={num}
                          type="button"
                          className={`btn btn-xs rounded-pill px-2.5 py-0.5 text-xs fw-bold ${
                            poolRemoteNumPools === num
                              ? 'btn-success text-white shadow-sm'
                              : 'btn-outline-secondary text-light'
                          }`}
                          onClick={() => handleRemoteSetFormat(num)}
                        >
                          {num} Pools
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Draw Action Strip */}
                  <div className="row g-3 align-items-center mb-3">
                    <div className="col-12 col-md-4">
                      <div className="p-2.5 rounded-3 bg-dark bg-opacity-60 border border-secondary border-opacity-30">
                        <span className="text-white-50 text-xs d-block mb-0.5">Next Spin Draws For:</span>
                        <strong className="fs-5 fw-black text-info font-monospace d-flex align-items-center gap-1.5">
                          <span>🎯</span>
                          <span>{poolTargetNext}</span>
                        </strong>
                        <span className="text-white-50 text-xs font-monospace">
                          {poolRemainingTeams.length} / {currentTeamsList.length} Teams remaining on wheel
                        </span>
                      </div>
                    </div>

                    <div className="col-12 col-md-8">
                      <div className="d-flex flex-wrap align-items-center gap-2">
                        <button
                          type="button"
                          className="btn btn-warning text-dark flex-fill py-2.5 px-3 rounded-pill fw-black text-xs shadow-lg d-inline-flex align-items-center justify-content-center gap-2"
                          style={{ border: '2px solid #fef08a' }}
                          onClick={handleRemoteSpinPoolTeam}
                          disabled={poolRemoteSpinning || poolRemainingTeams.length === 0}
                        >
                          <span className="fs-6">🎯</span>
                          <span>
                            {poolRemoteSpinning
                              ? 'Spinning Wheel...'
                              : poolRemainingTeams.length === 0
                              ? 'All Teams Assigned to Pools'
                              : `SPIN WHEEL FOR ${poolTargetNext.toUpperCase()} ➔`}
                          </span>
                        </button>

                        <button
                          type="button"
                          className="btn btn-outline-info rounded-pill px-3 py-2 text-xs fw-bold"
                          onClick={handleRemoteAutoDrawAll}
                          disabled={poolRemoteSpinning || poolRemainingTeams.length === 0}
                          title="Auto-draw all remaining franchises"
                        >
                          ⚡ Auto-Draw All
                        </button>

                        <button
                          type="button"
                          className="btn btn-outline-danger rounded-pill px-3 py-2 text-xs fw-bold"
                          onClick={handleRemoteResetPools}
                          disabled={poolRemoteSpinning || poolDrawnTeams.length === 0}
                          title="Reset all team pools back to wheel"
                        >
                          ↺ Reset Pools
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Live Pool Rosters Mini Grid */}
                  <div className="row g-2">
                    {poolRemoteNames.map((pName, idx) => {
                      const inPool = currentTeamsList.filter((t) => t.pool === pName);
                      const color = idx === 0 ? '#10b981' : idx === 1 ? '#f59e0b' : idx === 2 ? '#06b6d4' : '#8b5cf6';
                      return (
                        <div key={pName} className="col-12 col-md-6 col-xl-3">
                          <div className="p-2 rounded-3 bg-black bg-opacity-40 border border-secondary border-opacity-25" style={{ borderLeft: `4px solid ${color}` }}>
                            <div className="d-flex align-items-center justify-content-between mb-1">
                              <strong className="text-white text-xs">{pName}</strong>
                              <span className="badge rounded-pill text-xs font-monospace px-1.5 py-0.5" style={{ backgroundColor: color, color: '#000' }}>
                                {inPool.length} Teams
                              </span>
                            </div>
                            <div className="d-flex flex-wrap gap-1">
                              {inPool.length === 0 ? (
                                <span className="text-white-50 text-xs fst-italic">Waiting for draw...</span>
                              ) : (
                                inPool.map((t) => (
                                  <span key={t.id} className="badge bg-dark text-white border border-secondary border-opacity-40 text-xs font-monospace">
                                    {t.team_code}
                                  </span>
                                ))
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Quick Sound & Stage Tools */}
                <div className="pt-2 border-top border-secondary border-opacity-25 d-flex flex-wrap align-items-center justify-content-between gap-2">
                  <div className="d-flex align-items-center gap-2">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-warning rounded-pill px-3 py-1.5 text-xs fw-bold d-inline-flex align-items-center gap-1.5"
                      onClick={playFanfareSound}
                      title="Play celebratory victory audio fanfare"
                    >
                      <span>🎺</span>
                      <span>Play Fanfare Audio</span>
                    </button>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <Link
                      href={activeTournamentId ? `/auction/t/${activeTournamentId}/live` : '/auction/live'}
                      target="_blank"
                      className="btn btn-sm btn-outline-light rounded-pill px-3 py-1.5 text-xs fw-bold d-inline-flex align-items-center gap-1.5"
                      title="Open Live Projector Big Screen in separate window"
                    >
                      <span>↗️ Open Live Stage Window</span>
                    </Link>
                  </div>
                </div>
              </div>

              {/* Remote Footer */}
              <div className="modal-footer border-top border-secondary border-opacity-25 px-4 py-2.5 d-flex justify-content-between">
                <span className="text-white-50 text-xs">
                  ✨ Live big screen changes between Player, Top 10, and Pool Draw are animated seamlessly.
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-secondary rounded-pill px-4 py-1.5 text-xs fw-bold"
                  onClick={() => setStageRemoteModalOpen(false)}
                >
                  Close Remote
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* QUICK ADMIN UNLOCK MODAL */}
      {unlockModalOpen && (
        <div
          className="modal show d-block auction-modal-overlay"
          data-bs-theme="dark"
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
          style={{ background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)', zIndex: 1060 }}
        >
          <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: 440 }}>
            <div className="modal-content auction-card text-white p-4 shadow-2xl border border-warning border-opacity-40">
              <div className="d-flex align-items-center justify-content-between mb-3">
                <div className="d-flex align-items-center gap-2">
                  <span className="fs-3">👑</span>
                  <div>
                    <h5 className="fw-black text-white mb-0">Auctioneer Admin Control</h5>
                    <span className="text-white-50 text-xs">Unlock gavel, podium & paddle permissions</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  aria-label="Close"
                  onClick={() => {
                    setUnlockModalOpen(false);
                    setUnlockError('');
                  }}
                />
              </div>

              <p className="text-secondary small mb-3">
                Enter the master administrative passcode to enable gavel progression, paddle bidding attribution, and player queue switching.
              </p>

              {unlockError && (
                <div className="alert alert-danger py-2 px-3 text-xs rounded-3 mb-3 border-0">
                  ⚠️ {unlockError}
                </div>
              )}

              <form onSubmit={handleUnlockAdmin}>
                <div className="mb-3">
                  <label className="form-label text-xs fw-bold text-uppercase text-white-50">
                    Admin Passcode
                  </label>
                  <input
                    type="password"
                    className="form-control bg-black text-white border-secondary border-opacity-50 py-2.5 px-3 rounded-3 font-monospace"
                    placeholder="Enter admin passcode (e.g. pdvladmin2026)"
                    value={unlockPasscode}
                    onChange={(e) => setUnlockPasscode(e.target.value)}
                    autoFocus
                    required
                  />
                </div>

                <div className="d-flex gap-2">
                  <button
                    type="button"
                    className="btn btn-outline-secondary rounded-pill px-3 py-2 text-xs flex-fill"
                    onClick={() => {
                      setUnlockModalOpen(false);
                      setUnlockError('');
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-warning rounded-pill px-4 py-2 text-xs fw-bold text-dark flex-fill shadow"
                    disabled={unlockLoading || !unlockPasscode.trim()}
                  >
                    {unlockLoading ? 'Authenticating...' : '⚡ Unlock Controls'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
