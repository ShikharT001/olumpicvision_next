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
  const [dismissedTeamIds, setDismissedTeamIds] = useState(new Set());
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

        // Check real-time notifications for out-of-limit events
        const notif = data.notification || data.state?.last_notification;
        if (notif && notif.id && notif.id !== lastProcessedNotifRef.current) {
          lastProcessedNotifRef.current = notif.id;
          const isOut = notif.isOutOfLimit || notif.isExtraLimitReached ||
            (notif.type === 'sold' && (Number(notif.teamRemainingExtraPurse) <= 0 || Number(notif.teamRemainingPurse) <= 0));

          if (isOut) {
            const targetTeam = data.teams?.find((t) => String(t.id) === String(notif.teamId)) || {
              id: notif.teamId,
              team_name: notif.teamName,
              team_code: notif.teamCode,
              initial_purse: notif.teamInitialPurse || 25000,
              remaining_purse: notif.teamRemainingPurse || 0,
              initial_base_purse: notif.teamInitialBasePurse || 11400,
              remaining_base_purse: notif.teamRemainingBasePurse || 0,
              initial_extra_purse: notif.teamInitialExtraPurse || 13600,
              remaining_extra_purse: notif.teamRemainingExtraPurse || 0,
              primary_color: notif.teamColor || '#ef4444',
            };
            setRealtimeToast({
              teamName: notif.teamName,
              teamCode: notif.teamCode,
              limitAmount: notif.teamInitialPurse || 25000,
              remainingExtra: notif.teamRemainingExtraPurse !== undefined ? notif.teamRemainingExtraPurse : 0,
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

  // Find all teams that are currently out of extra limit or total limit
  const outOfLimitTeams = useMemo(() => {
    return liveTeams.filter((t) => {
      const extra = Number(t.remaining_extra_purse !== undefined ? t.remaining_extra_purse : 13600);
      const total = Number(t.remaining_purse !== undefined ? t.remaining_purse : 25000);
      return extra <= 0 || total <= 0;
    });
  }, [liveTeams]);

  // Auto-trigger modal when opening portal as a team or viewing a team whose limit is reached
  useEffect(() => {
    if (!activeTeamObj) return;

    const extra = Number(activeTeamObj.remaining_extra_purse !== undefined ? activeTeamObj.remaining_extra_purse : 13600);
    const total = Number(activeTeamObj.remaining_purse !== undefined ? activeTeamObj.remaining_purse : 25000);
    const isOutOfLimit = extra <= 0 || total <= 0;

    if (isOutOfLimit && !dismissedTeamIds.has(String(activeTeamObj.id))) {
      setSelectedAlertTeam(activeTeamObj);
      setIsOpen(true);
    }
  }, [activeTeamObj, dismissedTeamIds]);

  const handleDismiss = () => {
    if (selectedAlertTeam?.id) {
      setDismissedTeamIds((prev) => new Set([...prev, String(selectedAlertTeam.id)]));
    }
    setIsOpen(false);
  };

  const handleOpenForTeam = (t) => {
    setSelectedAlertTeam(t);
    setIsOpen(true);
  };

  // Team to display in modal
  const displayTeam = selectedAlertTeam || activeTeamObj || outOfLimitTeams[0] || null;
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

  const isExtraExhausted = remainingExtraPurse <= 0;
  const isTotalExhausted = remainingPurse <= 0;

  return (
    <>
      {/* 1. Real-time Toast Notification when a team hits limit */}
      {realtimeToast && (
        <div
          className="position-fixed bottom-0 end-0 p-3"
          style={{ zIndex: 1060 }}
          role="alert"
          aria-live="assertive"
          aria-atomic="true"
        >
          <div className="toast show bg-danger text-white border-0 shadow-2xl rounded-3 p-3 d-flex align-items-center gap-3">
            <span className="fs-3">🛑</span>
            <div className="flex-grow-1">
              <strong className="d-block fw-black text-uppercase text-xs" style={{ letterSpacing: '0.05em' }}>
                Budget Limit Reached
              </strong>
              <div className="small">
                <strong>{realtimeToast.teamName}</strong> has reached its extra purchasing limit (₹{formatRupees(realtimeToast.remainingExtra)} remaining of ₹13,600 pool).
              </div>
            </div>
            <button
              type="button"
              className="btn-close btn-close-white"
              onClick={() => setRealtimeToast(null)}
              aria-label="Close"
            ></button>
          </div>
        </div>
      )}

      {/* 2. Persistent Out-of-Limit Warning Banner for Current Team / Viewers */}
      {activeTeamObj && (Number(activeTeamObj.remaining_extra_purse ?? 13600) <= 0 || Number(activeTeamObj.remaining_purse ?? 25000) <= 0) && (
        <div
          className="w-100 bg-danger bg-opacity-95 text-white py-2 px-3 border-bottom border-danger shadow-sm d-flex align-items-center justify-content-between flex-wrap gap-2"
          style={{ zIndex: 1030 }}
        >
          <div className="d-flex align-items-center gap-2 text-xs fw-semibold">
            <span className="badge bg-black text-warning font-monospace px-2 py-0.5">⚠️ LIMIT REACHED</span>
            <span>
              <strong>{activeTeamObj.team_name} ({activeTeamObj.team_code})</strong> has reached its purchasing limit:{' '}
              Extra Purchasing Balance: <strong className="font-monospace text-warning">₹{formatRupees(activeTeamObj.remaining_extra_purse ?? 0)}</strong> / Total Left: <strong className="font-monospace">₹{formatRupees(activeTeamObj.remaining_purse ?? 0)}</strong>.
            </span>
          </div>
          <button
            type="button"
            className="btn btn-xs btn-light text-dark fw-bold rounded-pill px-3 py-1 text-xs shadow-sm"
            onClick={() => handleOpenForTeam(activeTeamObj)}
          >
            View Limit Alert Details
          </button>
        </div>
      )}

      {/* 3. Floating Navbar Pill when other teams in tournament are out of limit */}
      {outOfLimitTeams.length > 0 && (!activeTeamObj || (Number(activeTeamObj.remaining_extra_purse ?? 13600) > 0 && Number(activeTeamObj.remaining_purse ?? 25000) > 0)) && (
        <div
          className="position-fixed bottom-3 start-3"
          style={{ zIndex: 1040, bottom: '20px', left: '20px' }}
        >
          <button
            type="button"
            className="btn btn-sm btn-danger rounded-pill px-3 py-1.5 fw-bold text-xs shadow-lg d-flex align-items-center gap-2 border border-danger border-opacity-40 animate-pulse"
            onClick={() => handleOpenForTeam(outOfLimitTeams[0])}
            title="Click to view teams that have reached their budget limit"
          >
            <span>🛑</span>
            <span>
              {outOfLimitTeams.length} Team{outOfLimitTeams.length > 1 ? 's' : ''} Limit Reached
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
            <div className="modal-content auction-card text-white p-4 shadow-2xl border border-danger border-opacity-75 position-relative overflow-hidden">
              {/* Pulsing Alert Top Glow Bar */}
              <div
                className="position-absolute top-0 start-0 w-100"
                style={{
                  height: 4,
                  background: 'linear-gradient(90deg, #ef4444, #f59e0b, #ef4444)',
                }}
              />

              {/* Modal Header */}
              <div className="d-flex align-items-center justify-content-between mb-3 border-bottom border-secondary border-opacity-30 pb-2.5">
                <div className="d-flex align-items-center gap-2.5">
                  <div
                    className="rounded-circle d-flex align-items-center justify-content-center bg-danger bg-opacity-20 text-danger border border-danger border-opacity-40"
                    style={{ width: 44, height: 44, fontSize: '1.4rem' }}
                  >
                    ⚠️
                  </div>
                  <div>
                    <span className="badge bg-danger text-white text-xs font-monospace text-uppercase px-2 py-0.5 rounded-pill mb-1">
                      Official Budget Notice
                    </span>
                    <h5 className="modal-title fw-black text-white mb-0 fs-5">
                      PURCHASING LIMIT REACHED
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
                  className="p-3 rounded-3 border d-flex align-items-center justify-content-between"
                  style={{
                    backgroundColor: 'rgba(0, 0, 0, 0.4)',
                    borderColor: displayTeam.primary_color || '#ef4444',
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
                  <span className="badge bg-danger text-white px-2.5 py-1 rounded-pill text-xs fw-bold">
                    {isExtraExhausted ? 'EXTRA LIMIT EXHAUSTED' : 'BUDGET EXHAUSTED'}
                  </span>
                </div>

                {/* Team Switcher if multiple teams reached limit */}
                {outOfLimitTeams.length > 1 && (
                  <div className="d-flex align-items-center gap-1.5 flex-wrap">
                    <span className="text-secondary text-xs">Switch Team:</span>
                    {outOfLimitTeams.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className={`btn btn-xs rounded-pill px-2.5 py-0.5 text-xs fw-bold ${
                          displayTeam.id === t.id ? 'btn-danger text-white' : 'btn-outline-secondary text-light'
                        }`}
                        onClick={() => setSelectedAlertTeam(t)}
                      >
                        {t.team_code}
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
                        Extra Purchasing Pool
                      </span>
                      <strong className="text-white font-monospace fs-5 my-1">
                        ₹{formatRupees(initialExtraPurse)}
                      </strong>
                      <span className="text-white-50 text-xs">
                        Extra Spent: ₹{formatRupees(extraSpent)}
                      </span>
                    </div>
                  </div>

                  {/* Card 4: REMAINING BALANCE OF EXTRA PURCHASING (CRITICAL USER REQUIREMENT) */}
                  <div className="col-12 col-sm-6 col-lg-3">
                    <div className={`p-3 rounded-3 border text-center h-100 d-flex flex-column justify-content-between ${
                      isExtraExhausted
                        ? 'bg-danger bg-opacity-25 border-danger border-opacity-75 shadow-sm'
                        : 'bg-black bg-opacity-40 border-warning border-opacity-40'
                    }`}>
                      <span className="text-warning text-xs d-block text-uppercase fw-bold" style={{ fontSize: '0.68rem' }}>
                        Remaining Extra Balance
                      </span>
                      <strong className={`font-monospace fs-4 my-1 ${isExtraExhausted ? 'text-danger' : 'text-warning'}`}>
                        ₹{formatRupees(remainingExtraPurse)}
                      </strong>
                      <span className={`text-xs fw-bold ${isExtraExhausted ? 'text-danger' : 'text-success'}`}>
                        {isExtraExhausted ? '⛔ Out of Limit' : '✓ Active Balance'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Squad Progress */}
                <div className="p-2.5 rounded-3 bg-black bg-opacity-30 border border-secondary border-opacity-25 text-xs">
                  <div className="d-flex align-items-center justify-content-between mb-1">
                    <span className="text-secondary">Squad Size:</span>
                    <strong className="text-white">
                      {squadCount} / {maxSquad} Players Acquired ({Math.max(0, maxSquad - squadCount)} slots remaining)
                    </strong>
                  </div>
                  <div className="progress bg-secondary bg-opacity-30" style={{ height: 6 }}>
                    <div
                      className={`progress-bar ${isExtraExhausted ? 'bg-danger' : 'bg-warning'}`}
                      role="progressbar"
                      style={{ width: `${Math.min(100, (squadCount / maxSquad) * 100)}%` }}
                      aria-valuenow={squadCount}
                      aria-valuemin="0"
                      aria-valuemax={maxSquad}
                    />
                  </div>
                </div>

                {/* Two-Tier Formula Explanation Box */}
                <div className="p-3 rounded-3 bg-dark bg-opacity-60 border border-info border-opacity-30 text-xs">
                  <div className="d-flex align-items-start gap-2">
                    <span className="fs-5 text-info flex-shrink-0">💡</span>
                    <div>
                      <strong className="text-info d-block mb-1">
                        How Your Two-Tier Auction Budget Works
                      </strong>
                      <div className="text-secondary mb-0 leading-relaxed" style={{ fontSize: '0.78rem' }}>
                        Every team starts with a <strong>₹25,000 Total Budget</strong> split into two distinct tiers:
                        <ul className="mb-1 mt-1 ps-3">
                          <li>
                            <strong>₹11,400 Base Squad Budget:</strong> Dedicated to player base prices across 12 squad slots. Whenever a player is bought, their base price (e.g. ₹500, ₹300, ₹700, ₹1,000, or ₹2,000) is deducted directly from this ₹11,400 base purse.
                          </li>
                          <li>
                            <strong>₹13,600 Extra Purchasing Purse:</strong> Dedicated to extra bidding beyond base price. When extra bids are placed (e.g. a ₹500 base price player purchased for ₹1,500), ₹500 is cut from the ₹11,400 base purse, and the extra ₹1,000 is cut from this ₹13,600 purse.
                          </li>
                        </ul>
                        When your <strong>Remaining Extra Purchasing Balance</strong> reaches ₹0, this limit alert is triggered.
                      </div>
                    </div>
                  </div>
                </div>

                {/* Admin Authority Notice */}
                <div className="p-3 rounded-3 bg-dark bg-opacity-60 border border-warning border-opacity-30 text-xs">
                  <div className="d-flex align-items-start gap-2">
                    <span className="fs-5 text-warning flex-shrink-0">🛡️</span>
                    <div>
                      <strong className="text-warning d-block mb-1">
                        Admin Purchasing & Budget Authorization Notice
                      </strong>
                      <p className="text-secondary mb-0 leading-relaxed" style={{ fontSize: '0.78rem' }}>
                        In this live auction portal, <strong>all bids and purchases are executed directly by the Tournament Admin</strong>.
                        Teams are notified of their limits, but the Admin retains full authority to place bids above the limit, grant emergency purse funds, or adjust team starting budgets at any time.
                      </p>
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
                    className="btn btn-sm btn-danger rounded-pill px-4 py-1.5 fw-bold text-xs shadow-sm d-flex align-items-center gap-1.5"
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
