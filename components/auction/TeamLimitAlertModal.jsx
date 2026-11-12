'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

function formatRupees(num) {
  if (num === null || num === undefined || isNaN(Number(num))) return '0';
  return Number(num).toLocaleString('en-IN');
}

export default function TeamLimitAlertModal({
  tournament = null,
  tournamentId: propTournamentId,
  team = null,
  role = 'team',
  teams: propTeams = null,
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeTournamentId = propTournamentId || tournament?.id || tournament?.slug;

  const [liveTeams, setLiveTeams] = useState(propTeams || []);
  const [isOpen, setIsOpen] = useState(false);
  const [selectedAlertTeam, setSelectedAlertTeam] = useState(null);
  const [dismissedAlertKeys, setDismissedAlertKeys] = useState(new Set());
  const [realtimeToast, setRealtimeToast] = useState(null);
  const lastProcessedNotifRef = useRef(null);

  // Poll or sync live auction teams & state
  useEffect(() => {
    let isMounted = true;
    const fetchState = async () => {
      try {
        const url = activeTournamentId
          ? `/api/auction/state?tournamentId=${encodeURIComponent(activeTournamentId)}`
          : '/api/auction/state';
        const res = await fetch(url);
        if (!res.ok) return;
        const data = await res.json();
        if (!isMounted) return;

        if (Array.isArray(data.teams) && data.teams.length > 0) {
          setLiveTeams(data.teams);
        }

        // Check real-time notifications for 80% warning and 100% out-of-limit events
        const notif = data.notification || data.state?.last_notification;
        if (notif && notif.id && notif.id !== lastProcessedNotifRef.current) {
          lastProcessedNotifRef.current = notif.id;

          const remainingExtra = Number(notif.teamRemainingExtraPurse !== undefined ? notif.teamRemainingExtraPurse : 13600);
          const initialExtra = Number(notif.teamInitialExtraPurse || 13600);
          const extraSpent = Math.max(0, initialExtra - remainingExtra);
          const is80 = extraSpent >= 0.8 * initialExtra;
          const is100 = remainingExtra <= 0 || Number(notif.teamRemainingPurse) <= 0;

          if (is80 || is100 || notif.isExtra80PercentUsed || notif.isOutOfLimit || notif.isExtraLimitReached) {
            const targetTeam = data.teams?.find((t) => String(t.id) === String(notif.teamId)) || {
              id: notif.teamId,
              team_name: notif.teamName,
              team_code: notif.teamCode,
              initial_purse: notif.teamInitialPurse || 25000,
              remaining_purse: notif.teamRemainingPurse || 0,
              initial_base_purse: notif.teamInitialBasePurse || 11400,
              remaining_base_purse: notif.teamRemainingBasePurse || 0,
              initial_extra_purse: initialExtra,
              remaining_extra_purse: remainingExtra,
              primary_color: notif.teamColor || '#ef4444',
            };

            const alertLevel = is100 ? '100' : '80';
            const alertKey = `${targetTeam.id}-${alertLevel}`;

            setRealtimeToast({
              level: alertLevel,
              teamName: notif.teamName,
              teamCode: notif.teamCode,
              remainingExtra,
              initialExtra,
              extraSpent,
            });

            setSelectedAlertTeam(targetTeam);
            setIsOpen(true);
          }
        }
      } catch {}
    };

    fetchState();
    const interval = setInterval(fetchState, 4000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [activeTournamentId]);

  // Determine which team the viewer belongs to or is viewing
  const currentTeamId = useMemo(() => {
    if (team?.id) return String(team.id);
    const qId = searchParams?.get('teamId');
    if (qId) return String(qId);
    return null;
  }, [team, searchParams]);

  // Find the focused/active team
  const activeTeamObj = useMemo(() => {
    if (!currentTeamId || liveTeams.length === 0) return null;
    return liveTeams.find((t) => String(t.id) === currentTeamId || String(t.team_code) === currentTeamId) || null;
  }, [currentTeamId, liveTeams]);

  // Helper to evaluate team budget alert levels
  const evaluateTeamAlert = (t) => {
    if (!t) return { is80: false, is100: false, level: null, extraSpent: 0, remainingExtra: 13600, initialExtra: 13600 };
    const initialExtra = Number(t.initial_extra_purse || tournament?.default_extra_purse || 13600);
    const remainingExtra = Number(t.remaining_extra_purse !== undefined ? t.remaining_extra_purse : initialExtra);
    const remainingTotal = Number(t.remaining_purse !== undefined ? t.remaining_purse : 25000);
    const extraSpent = Math.max(0, initialExtra - remainingExtra);
    const is80 = extraSpent >= 0.8 * initialExtra;
    const is100 = remainingExtra <= 0 || remainingTotal <= 0;
    const level = is100 ? '100' : is80 ? '80' : null;
    return { is80, is100, level, extraSpent, remainingExtra, initialExtra, remainingTotal };
  };

  // Find all teams that are currently in alert state (>= 80% or 100% exhausted)
  const alertTeams = useMemo(() => {
    return liveTeams
      .map((t) => ({ team: t, ...evaluateTeamAlert(t) }))
      .filter((item) => item.is80 || item.is100);
  }, [liveTeams, tournament]);

  const activeTeamAlert = useMemo(() => evaluateTeamAlert(activeTeamObj), [activeTeamObj, tournament]);

  // Auto-trigger modal when opening portal as a team or viewing a team whose limit or 80% mark is reached
  useEffect(() => {
    if (!activeTeamObj) return;

    const { is80, is100, level } = activeTeamAlert;
    if (!level) return;

    const alertKey = `${activeTeamObj.id}-${level}`;
    if (!dismissedAlertKeys.has(alertKey)) {
      setSelectedAlertTeam(activeTeamObj);
      setIsOpen(true);
    }
  }, [activeTeamObj, activeTeamAlert, dismissedAlertKeys]);

  const handleDismiss = () => {
    if (selectedAlertTeam?.id) {
      const { level } = evaluateTeamAlert(selectedAlertTeam);
      if (level) {
        setDismissedAlertKeys((prev) => new Set([...prev, `${selectedAlertTeam.id}-${level}`]));
      }
    }
    setIsOpen(false);
  };

  const handleOpenForTeam = (t) => {
    setSelectedAlertTeam(t);
    setIsOpen(true);
  };

  // Team to display in modal
  const displayTeam = selectedAlertTeam || activeTeamObj || alertTeams[0]?.team || null;
  const teamAlertData = useMemo(() => evaluateTeamAlert(displayTeam), [displayTeam, tournament]);

  const initialPurse = Number(displayTeam?.initial_purse || tournament?.default_purse || 25000);
  const remainingPurse = Number(displayTeam?.remaining_purse !== undefined ? displayTeam.remaining_purse : initialPurse);
  const initialBasePurse = Number(displayTeam?.initial_base_purse || tournament?.default_base_purse || 11400);
  const remainingBasePurse = Number(displayTeam?.remaining_base_purse !== undefined ? displayTeam.remaining_base_purse : initialBasePurse);
  const initialExtraPurse = Number(displayTeam?.initial_extra_purse || tournament?.default_extra_purse || 13600);
  const remainingExtraPurse = Number(displayTeam?.remaining_extra_purse !== undefined ? displayTeam.remaining_extra_purse : initialExtraPurse);
  const extraSpent = Math.max(0, initialExtraPurse - remainingExtraPurse);
  const totalSpent = Math.max(0, initialPurse - remainingPurse);
  const squadCount = Number(displayTeam?.squad_count || displayTeam?.squad?.length || 0);
  const maxSquad = Number(displayTeam?.max_squad_size || tournament?.max_squad_size || 12);

  const is100Exhausted = teamAlertData.is100 || remainingExtraPurse <= 0;
  const is80Warning = teamAlertData.is80 && !is100Exhausted;

  return (
    <>
      {/* 1. Real-time Toast Notification when a team hits 80% or 100% limit */}
      {realtimeToast && (
        <div
          className="position-fixed bottom-0 end-0 p-3"
          style={{ zIndex: 1060 }}
          role="alert"
          aria-live="assertive"
          aria-atomic="true"
        >
          <div
            className={`toast show text-white border-0 shadow-2xl rounded-3 p-3 d-flex align-items-center gap-3 ${
              realtimeToast.level === '100' ? 'bg-danger' : 'bg-warning text-dark'
            }`}
          >
            <span className="fs-3">{realtimeToast.level === '100' ? '🛑' : '⚠️'}</span>
            <div className="flex-grow-1">
              <strong
                className={`d-block fw-black text-uppercase text-xs ${
                  realtimeToast.level === '100' ? 'text-white' : 'text-dark'
                }`}
                style={{ letterSpacing: '0.05em' }}
              >
                {realtimeToast.level === '100' ? 'Budget Limit Reached (100% Used)' : '80% Extra Budget Alert'}
              </strong>
              <div className={`small ${realtimeToast.level === '100' ? 'text-white' : 'text-dark'}`}>
                <strong>{realtimeToast.teamName}</strong>{' '}
                {realtimeToast.level === '100'
                  ? `has completely exhausted its extra purchasing pool (₹0 remaining of ₹13,600).`
                  : `has used 80% of its extra pool (₹${formatRupees(realtimeToast.extraSpent)} used · only ₹${formatRupees(realtimeToast.remainingExtra)} left).`}
              </div>
            </div>
            <button
              type="button"
              className={`btn-close ${realtimeToast.level === '100' ? 'btn-close-white' : ''}`}
              onClick={() => setRealtimeToast(null)}
              aria-label="Close"
            ></button>
          </div>
        </div>
      )}

      {/* 2. Persistent Warning Banner for Current Team / Viewers */}
      {activeTeamObj && (activeTeamAlert.is80 || activeTeamAlert.is100) && (
        <div
          className={`w-100 py-2 px-3 shadow-sm d-flex align-items-center justify-content-between flex-wrap gap-2 ${
            activeTeamAlert.is100
              ? 'bg-danger bg-opacity-95 text-white border-bottom border-danger'
              : 'bg-warning bg-opacity-95 text-dark border-bottom border-warning'
          }`}
          style={{ zIndex: 1030 }}
        >
          <div className="d-flex align-items-center gap-2 text-xs fw-semibold">
            <span
              className={`badge font-monospace px-2 py-0.5 ${
                activeTeamAlert.is100 ? 'bg-black text-danger' : 'bg-dark text-warning'
              }`}
            >
              {activeTeamAlert.is100 ? '🛑 100% LIMIT REACHED' : '⚠️ 80% BUDGET USED'}
            </span>
            <span>
              <strong>{activeTeamObj.team_name} ({activeTeamObj.team_code})</strong>:{' '}
              {activeTeamAlert.is100 ? (
                <>
                  Extra Purchasing Pool is <strong>completely exhausted</strong> (₹0 left of ₹13,600). Further bids above base price are blocked.
                </>
              ) : (
                <>
                  <strong>80% of Extra Pool is used</strong> (₹{formatRupees(activeTeamAlert.extraSpent)} of ₹13,600). Remaining extra:{' '}
                  <strong className="font-monospace">₹{formatRupees(activeTeamAlert.remainingExtra)}</strong>.
                </>
              )}
            </span>
          </div>
          <button
            type="button"
            className={`btn btn-xs fw-bold rounded-pill px-3 py-1 text-xs shadow-sm ${
              activeTeamAlert.is100 ? 'btn-light text-dark' : 'btn-dark text-white'
            }`}
            onClick={() => handleOpenForTeam(activeTeamObj)}
          >
            View Budget Details
          </button>
        </div>
      )}

      {/* 3. Floating Navbar Pill when teams in tournament are at 80% or 100% */}
      {alertTeams.length > 0 && (!activeTeamObj || (!activeTeamAlert.is80 && !activeTeamAlert.is100)) && (
        <div
          className="position-fixed bottom-3 start-3"
          style={{ zIndex: 1040, bottom: '20px', left: '20px' }}
        >
          <button
            type="button"
            className={`btn btn-sm rounded-pill px-3 py-1.5 fw-bold text-xs shadow-lg d-flex align-items-center gap-2 animate-pulse ${
              alertTeams.some((i) => i.is100) ? 'btn-danger border border-danger' : 'btn-warning text-dark border border-warning'
            }`}
            onClick={() => handleOpenForTeam(alertTeams[0].team)}
            title="Click to view teams that have reached 80% or 100% budget limit"
          >
            <span>{alertTeams.some((i) => i.is100) ? '🛑' : '⚠️'}</span>
            <span>
              {alertTeams.length} Team{alertTeams.length > 1 ? 's' : ''} Budget Alert (80% / 100%)
            </span>
          </button>
        </div>
      )}

      {/* 4. MAIN POPUP ALERT NOTIFICATION MODAL */}
      {isOpen && displayTeam && (
        <div
          className="modal show d-block auction-modal-overlay"
          data-bs-theme="dark"
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-lg modal-dialog-centered auction-modal-pop">
            <div
              className={`modal-content auction-card text-white p-4 shadow-2xl position-relative overflow-hidden border ${
                is100Exhausted ? 'border-danger border-opacity-75' : 'border-warning border-opacity-75'
              }`}
            >
              {/* Pulsing Alert Top Glow Bar */}
              <div
                className="position-absolute top-0 start-0 w-100"
                style={{
                  height: 4,
                  background: is100Exhausted
                    ? 'linear-gradient(90deg, #ef4444, #f59e0b, #ef4444)'
                    : 'linear-gradient(90deg, #f59e0b, #eab308, #f59e0b)',
                }}
              />

              {/* Modal Header */}
              <div className="d-flex align-items-center justify-content-between mb-3 border-bottom border-secondary border-opacity-30 pb-2.5">
                <div className="d-flex align-items-center gap-2.5">
                  <div
                    className={`rounded-circle d-flex align-items-center justify-content-center border ${
                      is100Exhausted
                        ? 'bg-danger bg-opacity-20 text-danger border-danger border-opacity-40'
                        : 'bg-warning bg-opacity-20 text-warning border-warning border-opacity-40'
                    }`}
                    style={{ width: 44, height: 44, fontSize: '1.4rem' }}
                  >
                    {is100Exhausted ? '🛑' : '⚠️'}
                  </div>
                  <div>
                    <span
                      className={`badge text-xs font-monospace text-uppercase px-2 py-0.5 rounded-pill mb-1 ${
                        is100Exhausted ? 'bg-danger text-white' : 'bg-warning text-dark fw-bold'
                      }`}
                    >
                      {is100Exhausted ? 'Official Budget Notice · 100% Limit' : 'Official Budget Alert · 80% Threshold'}
                    </span>
                    <h5 className="modal-title fw-black text-white mb-0 fs-5">
                      {is100Exhausted ? 'EXTRA PURCHASING LIMIT REACHED' : '80% EXTRA BUDGET USED ALERT'}
                    </h5>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={handleDismiss}
                  aria-label="Close"
                ></button>
              </div>

              {/* Modal Body */}
              <div className="vstack gap-3">
                {/* Team Identity Banner */}
                <div
                  className="p-3 rounded-3 border d-flex align-items-center justify-content-between flex-wrap gap-2"
                  style={{
                    backgroundColor: 'rgba(0, 0, 0, 0.4)',
                    borderColor: displayTeam.primary_color || (is100Exhausted ? '#ef4444' : '#f59e0b'),
                    borderLeftWidth: 4,
                  }}
                >
                  <div className="d-flex align-items-center gap-2.5">
                    <span
                      className="rounded-circle d-inline-block shadow-sm"
                      style={{
                        width: 24,
                        height: 24,
                        backgroundColor: displayTeam.primary_color || '#ef4444',
                      }}
                    />
                    <div>
                      <h6 className="fw-black text-white mb-0 fs-6">
                        {displayTeam.team_name}
                      </h6>
                      <span className="text-secondary text-xs font-monospace">
                        Team Code: <strong className="text-info">{displayTeam.team_code}</strong>
                        {displayTeam.owner_name ? ` · Owner: ${displayTeam.owner_name}` : ''}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`badge px-2.5 py-1 rounded-pill text-xs fw-bold ${
                      is100Exhausted ? 'bg-danger text-white' : 'bg-warning text-dark'
                    }`}
                  >
                    {is100Exhausted ? '🛑 100% EXTRA LIMIT EXHAUSTED' : '⚠️ 80% EXTRA POOL CONSUMED'}
                  </span>
                </div>

                {/* Team Switcher if multiple teams reached alert threshold */}
                {alertTeams.length > 1 && (
                  <div className="d-flex align-items-center gap-1.5 flex-wrap">
                    <span className="text-secondary text-xs">Switch Team:</span>
                    {alertTeams.map(({ team: t, is100 }) => (
                      <button
                        key={t.id}
                        type="button"
                        className={`btn btn-xs rounded-pill px-2.5 py-0.5 text-xs fw-bold ${
                          displayTeam.id === t.id
                            ? is100 ? 'btn-danger text-white' : 'btn-warning text-dark'
                            : 'btn-outline-secondary text-light'
                        }`}
                        onClick={() => setSelectedAlertTeam(t)}
                      >
                        {t.team_code} {is100 ? '(100%)' : '(80%)'}
                      </button>
                    ))}
                  </div>
                )}

                {/* 4 Financial Cards (Two-Tier System) */}
                <div className="row g-2">
                  {/* Card 1: Total Starting Limit */}
                  <div className="col-12 col-sm-6 col-lg-3">
                    <div className="p-3 rounded-3 bg-black bg-opacity-40 border border-secondary border-opacity-30 text-center h-100 d-flex flex-column justify-content-between">
                      <span className="text-secondary text-xs d-block text-uppercase fw-semibold" style={{ fontSize: '0.68rem' }}>
                        Total Budget Limit
                      </span>
                      <strong className="text-warning font-monospace fs-5 my-1">
                        ₹{formatRupees(initialPurse)}
                      </strong>
                      <span className="text-white-50 text-xs">
                        Spent: ₹{formatRupees(totalSpent)}
                      </span>
                    </div>
                  </div>

                  {/* Card 2: Base Squad Reserve */}
                  <div className="col-12 col-sm-6 col-lg-3">
                    <div className="p-3 rounded-3 bg-black bg-opacity-40 border border-info border-opacity-30 text-center h-100 d-flex flex-column justify-content-between">
                      <span className="text-info text-xs d-block text-uppercase fw-semibold" style={{ fontSize: '0.68rem' }}>
                        Base Price Purse (₹11.4k)
                      </span>
                      <strong className="text-info font-monospace fs-5 my-1">
                        ₹{formatRupees(remainingBasePurse)}
                      </strong>
                      <span className="text-white-50 text-xs">
                        Base Cut: ₹{formatRupees(initialBasePurse - remainingBasePurse)}
                      </span>
                    </div>
                  </div>

                  {/* Card 3: Extra Purchasing Limit Pool */}
                  <div className="col-12 col-sm-6 col-lg-3">
                    <div className="p-3 rounded-3 bg-black bg-opacity-40 border border-secondary border-opacity-30 text-center h-100 d-flex flex-column justify-content-between">
                      <span className="text-secondary text-xs d-block text-uppercase fw-semibold" style={{ fontSize: '0.68rem' }}>
                        Extra Pool (₹13,600 Max)
                      </span>
                      <strong className="text-white font-monospace fs-5 my-1">
                        ₹{formatRupees(initialExtraPurse)}
                      </strong>
                      <span className="text-white-50 text-xs">
                        Extra Spent: ₹{formatRupees(extraSpent)} ({Math.min(100, Math.round((extraSpent / initialExtraPurse) * 100))}%)
                      </span>
                    </div>
                  </div>

                  {/* Card 4: REMAINING BALANCE OF EXTRA PURCHASING */}
                  <div className="col-12 col-sm-6 col-lg-3">
                    <div className={`p-3 rounded-3 border text-center h-100 d-flex flex-column justify-content-between ${
                      is100Exhausted
                        ? 'bg-danger bg-opacity-25 border-danger border-opacity-75 shadow-sm'
                        : is80Warning
                        ? 'bg-warning bg-opacity-20 border-warning border-opacity-75 shadow-sm'
                        : 'bg-black bg-opacity-40 border-warning border-opacity-40'
                    }`}>
                      <span className="text-warning text-xs d-block text-uppercase fw-bold" style={{ fontSize: '0.68rem' }}>
                        Remaining Extra Pool
                      </span>
                      <strong className={`font-monospace fs-4 my-1 ${is100Exhausted ? 'text-danger' : is80Warning ? 'text-warning' : 'text-success'}`}>
                        ₹{formatRupees(remainingExtraPurse)}
                      </strong>
                      <span className={`text-xs fw-bold ${is100Exhausted ? 'text-danger' : is80Warning ? 'text-warning' : 'text-success'}`}>
                        {is100Exhausted ? '🛑 100% Exhausted' : is80Warning ? '⚠️ 80% Consumed' : '✓ Active Balance'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Squad Progress & Extra Consumption Bar */}
                <div className="p-2.5 rounded-3 bg-black bg-opacity-30 border border-secondary border-opacity-25 text-xs">
                  <div className="d-flex align-items-center justify-content-between mb-1">
                    <span className="text-secondary">Extra Purchasing Pool Used:</span>
                    <strong className={is100Exhausted ? 'text-danger' : is80Warning ? 'text-warning' : 'text-light'}>
                      ₹{formatRupees(extraSpent)} / ₹{formatRupees(initialExtraPurse)} ({Math.min(100, Math.round((extraSpent / initialExtraPurse) * 100))}%)
                    </strong>
                  </div>
                  <div className="progress bg-secondary bg-opacity-30 mb-2" style={{ height: 8 }}>
                    <div
                      className={`progress-bar ${is100Exhausted ? 'bg-danger' : is80Warning ? 'bg-warning' : 'bg-info'}`}
                      role="progressbar"
                      style={{ width: `${Math.min(100, (extraSpent / initialExtraPurse) * 100)}%` }}
                      aria-valuenow={extraSpent}
                      aria-valuemin="0"
                      aria-valuemax={initialExtraPurse}
                    />
                  </div>

                  <div className="d-flex align-items-center justify-content-between text-2xs text-secondary pt-1 border-top border-secondary border-opacity-15">
                    <span>Squad Size: <strong className="text-white">{squadCount} / {maxSquad} Players</strong></span>
                    <span>Remaining Slots: <strong className="text-info">{Math.max(0, maxSquad - squadCount)}</strong></span>
                  </div>
                </div>

                {/* Alert Message Box */}
                <div
                  className={`p-3 rounded-3 border text-xs ${
                    is100Exhausted
                      ? 'bg-danger bg-opacity-15 border-danger border-opacity-40'
                      : 'bg-warning bg-opacity-15 border-warning border-opacity-40'
                  }`}
                >
                  <div className="d-flex align-items-start gap-2">
                    <span className="fs-5 flex-shrink-0">{is100Exhausted ? '🛑' : '⚠️'}</span>
                    <div>
                      <strong className={`d-block mb-1 ${is100Exhausted ? 'text-danger' : 'text-warning'}`}>
                        {is100Exhausted
                          ? 'Extra Purchasing Pool (₹13,600) Is Completely Exhausted'
                          : 'Warning: 80% of Extra Purchasing Pool (₹13,600) Is Consumed'}
                      </strong>
                      <p className="text-secondary mb-0 leading-relaxed" style={{ fontSize: '0.78rem' }}>
                        {is100Exhausted ? (
                          <>
                            <strong>{displayTeam.team_name}</strong> has spent all ₹13,600 of its extra purchasing pool.
                            Under tournament auction rules, the team <strong>cannot place any further bids above player base price</strong>.
                            The team can only acquire remaining players strictly at their base price (e.g. ₹500, ₹700, ₹1,000) using the remaining ₹11,400 base pool.
                          </>
                        ) : (
                          <>
                            <strong>{displayTeam.team_name}</strong> has utilized over 80% of its ₹13,600 extra purchasing pool
                            (₹{formatRupees(extraSpent)} spent). Only <strong className="text-warning">₹{formatRupees(remainingExtraPurse)}</strong> remains for bidding beyond base prices.
                            Please budget cautiously so that you do not exhaust your extra pool before filling your 12 squad slots!
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Two-Tier Formula Explanation Box */}
                <div className="p-3 rounded-3 bg-dark bg-opacity-60 border border-info border-opacity-30 text-xs">
                  <div className="d-flex align-items-start gap-2">
                    <span className="fs-5 text-info flex-shrink-0">💡</span>
                    <div>
                      <strong className="text-info d-block mb-1">
                        How the Two-Tier Auction Budget Works
                      </strong>
                      <div className="text-secondary mb-0 leading-relaxed" style={{ fontSize: '0.78rem' }}>
                        Every team has a <strong>₹25,000 Total Budget</strong> divided into two strict pools:
                        <ul className="mb-1 mt-1 ps-3">
                          <li>
                            <strong>₹11,400 Base Squad Budget:</strong> Dedicated to player base prices across 12 squad slots. Whenever a player is bought, their base price is deducted directly from this ₹11,400 pool.
                          </li>
                          <li>
                            <strong>₹13,600 Extra Purchasing Pool:</strong> Dedicated to bids above base price. When extra bids are placed (e.g. a ₹1,000 base player bought for ₹3,000), ₹1,000 is deducted from the base pool and the remaining ₹2,000 is deducted from this ₹13,600 pool.
                          </li>
                        </ul>
                        The maximum extra price any team can ever spend is strictly capped at <strong>₹13,600</strong>.
                      </div>
                    </div>
                  </div>
                </div>

                {/* Action Footer */}
                <div className="d-flex align-items-center justify-content-between pt-2 border-top border-secondary border-opacity-25 flex-wrap gap-2">
                  <span className="text-secondary text-xs">
                    Tournament: <strong className="text-light">{tournament?.tournament_name || 'Live Auction'}</strong>
                  </span>
                  <button
                    type="button"
                    className={`btn btn-sm rounded-pill px-4 py-1.5 fw-bold text-xs shadow-sm d-flex align-items-center gap-1.5 ${
                      is100Exhausted ? 'btn-danger text-white' : 'btn-warning text-dark'
                    }`}
                    onClick={handleDismiss}
                  >
                    <span>✓</span>
                    <span>I Understand / Acknowledge</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
