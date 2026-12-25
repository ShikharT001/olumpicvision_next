'use client';

import { useEffect, useState } from 'react';
import { MARATHON_EVENT, isMarathonRegistrationOpen } from '@/lib/marathon';
import { useMarathonModal } from '@/components/MarathonModalContext';

/**
 * AdModal — First-visit advertisement popup for Saphale Lions Hill Marathon 2026.
 *
 * Props:
 *  onRegister — optional callback fired when the user clicks the banner or status button
 *  onClose    — optional callback fired when the user closes the modal
 */
export default function AdModal({ onRegister, onClose }) {
  const [visible, setVisible] = useState(false);
  const { openRegistrationModal } = useMarathonModal();
  const registrationOpen = isMarathonRegistrationOpen();

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('ad') === '1' || urlParams.get('preview_ad') === 'true') {
      const immediateTimer = setTimeout(() => setVisible(true), 50);
      return () => clearTimeout(immediateTimer);
    }

    const seen = sessionStorage.getItem('adModalSeen_saphale2026');
    if (!seen) {
      const timer = setTimeout(() => setVisible(true), 700);
      return () => clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [visible]);

  const handleClose = (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    sessionStorage.setItem('adModalSeen_saphale2026', '1');
    setVisible(false);
    onClose && onClose();
  };

  const handleRegister = (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    sessionStorage.setItem('adModalSeen_saphale2026', '1');
    setVisible(false);
    if (onRegister) {
      onRegister();
      return;
    }
    openRegistrationModal();
  };

  if (!visible) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        id="ad-modal-backdrop"
        onClick={handleClose}
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(10, 15, 30, 0.78)',
          backdropFilter: 'blur(5px)',
          zIndex: 9990,
          animation: 'adFadeIn 0.3s ease',
        }}
      />

      {/* Modal Container */}
      <div
        id="ad-modal"
        role="dialog"
        aria-modal="true"
        aria-label={MARATHON_EVENT.title}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9991,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            pointerEvents: 'auto',
            position: 'relative',
            background: '#ffffff',
            borderRadius: '20px',
            overflow: 'hidden',
            boxShadow: '0 32px 80px rgba(0, 0, 0, 0.52), 0 0 0 1px rgba(255, 255, 255, 0.12)',
            maxWidth: '500px',
            width: '100%',
            animation: 'adSlideUp 0.38s cubic-bezier(0.34, 1.56, 0.64, 1)',
          }}
        >
          {/* Close Button */}
          <button
            id="ad-modal-close"
            type="button"
            onClick={handleClose}
            aria-label="Close advertisement"
            style={{
              position: 'absolute',
              top: '12px',
              right: '12px',
              zIndex: 25,
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              border: '1px solid rgba(255,255,255,0.25)',
              background: 'rgba(15, 23, 42, 0.78)',
              color: '#ffffff',
              fontSize: '18px',
              fontWeight: 700,
              lineHeight: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
            }}
          >
            ✕
          </button>

          {/* Clickable Marathon Banner Image */}
          <button
            type="button"
            onClick={handleRegister}
            title={
              registrationOpen
                ? 'Click to register for Saphale Lions Hill Marathon 2026'
                : 'View Saphale Lions Hill Marathon registration status'
            }
            style={{
              display: 'block',
              width: '100%',
              padding: 0,
              border: 'none',
              background: '#f8fafc',
              cursor: 'pointer',
              position: 'relative',
            }}
          >
            <img
              src={MARATHON_EVENT.bannerImage}
              alt={`${MARATHON_EVENT.title} Official Banner`}
              style={{
                width: '100%',
                maxHeight: registrationOpen ? '72vh' : '58vh',
                display: 'block',
                objectFit: 'contain',
                backgroundColor: '#ffffff',
              }}
            />
          </button>

          {!registrationOpen && (
            <div
              role="status"
              style={{
                background: '#fef2f2',
                borderTop: '1px solid #fecaca',
                borderBottom: '1px solid #fecaca',
                color: '#991b1b',
                padding: '10px 18px',
                fontSize: '0.82rem',
                lineHeight: 1.45,
                textAlign: 'center',
              }}
            >
              <strong style={{ display: 'block', color: '#7f1d1d' }}>
                {MARATHON_EVENT.registrationClosedTitle}
              </strong>
              <span>{MARATHON_EVENT.registrationClosedMessage}</span>
            </div>
          )}

          {/* Bottom Action Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '14px 18px',
              background: 'linear-gradient(135deg, #0b2d6b, #0f172a)',
              gap: '12px',
            }}
          >
            <div style={{ minWidth: 0 }}>
              <p
                style={{
                  margin: 0,
                  color: '#facc15',
                  fontWeight: 800,
                  fontSize: '0.84rem',
                  letterSpacing: '0.4px',
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {MARATHON_EVENT.title}
              </p>
              <p
                style={{
                  margin: 0,
                  color: 'rgba(255, 255, 255, 0.78)',
                  fontSize: '0.73rem',
                  marginTop: '2px',
                }}
              >
                {MARATHON_EVENT.dateLabel} • 6:30 AM • 3–8 KM
              </p>
            </div>

            <button
              id="ad-modal-register-btn"
              type="button"
              onClick={handleRegister}
              style={{
                flexShrink: 0,
                background: 'linear-gradient(135deg, #facc15, #f59e0b)',
                color: '#0f172a',
                border: 'none',
                borderRadius: '50px',
                padding: '10px 20px',
                fontWeight: 800,
                fontSize: '0.8rem',
                letterSpacing: '0.6px',
                textTransform: 'uppercase',
                cursor: 'pointer',
                boxShadow: '0 6px 20px rgba(250, 204, 21, 0.35)',
              }}
            >
              {registrationOpen ? 'Register Now' : 'Applications Closed'}
            </button>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes adFadeIn {
          from { opacity: 0; }
          to   { opacity: 1; }
        }
        @keyframes adSlideUp {
          from { opacity: 0; transform: translateY(36px) scale(0.96); }
          to   { opacity: 1; transform: translateY(0)   scale(1); }
        }
      `}</style>
    </>
  );
}
