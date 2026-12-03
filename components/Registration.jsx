'use client';

import { useState } from 'react';
import { AGE_CATEGORIES, MARATHON_EVENT, RACE_DISTANCE_RULES } from '@/lib/marathon';
import { useMarathonModal } from '@/components/MarathonModalContext';

const PARTNER_LOGOS = [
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
];

export default function RegistrationSection() {
  const { openRegistrationModal } = useMarathonModal();
  const [bannerZoomOpen, setBannerZoomOpen] = useState(false);

  return (
    <section
      id="register"
      className="py-5"
      style={{ background: 'linear-gradient(180deg, #f8fafc 0%, #eef4ff 100%)' }}
    >
      <div className="container">
        <div className="row justify-content-center">
          <div className="col-lg-11 col-xl-10">
            <div
              className="card border-0 rounded-4 overflow-hidden"
              style={{ boxShadow: '0 24px 64px rgba(11, 45, 107, 0.12)' }}
            >
              {/* Top Event Header */}
              <div
                className="p-4 p-md-5 text-white d-flex flex-column flex-md-row align-items-center justify-content-between gap-4 text-center text-md-start"
                style={{
                  background: 'linear-gradient(135deg, #092457 0%, #103b8a 65%, #164eb3 100%)',
                  borderBottom: '5px solid #facc15',
                }}
              >
                <img
                  src={MARATHON_EVENT.logos.lionsInternational}
                  alt="Lions International Logo"
                  className="rounded-circle bg-white p-1 shadow-sm"
                  style={{ width: '88px', height: '88px', objectFit: 'contain' }}
                />

                <div className="flex-grow-1 text-center px-md-3">
                  <span
                    className="badge rounded-pill text-uppercase fw-bold mb-2 px-3 py-2"
                    style={{
                      background: 'rgba(250, 204, 21, 0.18)',
                      color: '#fde047',
                      letterSpacing: '0.8px',
                      border: '1px solid rgba(250, 204, 21, 0.45)',
                    }}
                  >
                    {MARATHON_EVENT.district}
                  </span>
                  <h2
                    className="fw-extrabold mb-1"
                    style={{
                      color: '#ffffff',
                      fontSize: 'clamp(1.35rem, 3.2vw, 2.1rem)',
                      letterSpacing: '0.5px',
                    }}
                  >
                    SAPHALE LIONS HILL MARATHON 2026
                  </h2>
                  <p className="mb-0 text-warning fw-semibold small">
                    {MARATHON_EVENT.subtitle} • Organized by {MARATHON_EVENT.organizer}
                  </p>
                </div>

                <img
                  src={MARATHON_EVENT.logos.lionsClubSaphale}
                  alt="Lions Club of Saphale Logo"
                  className="rounded-circle bg-white p-1 shadow-sm"
                  style={{ width: '88px', height: '88px', objectFit: 'contain' }}
                />
              </div>

              <div className="card-body p-3 p-sm-4 p-md-5 bg-white text-dark">
                {/* Banner + Event Info Showcase */}
                <div className="row g-4 align-items-center pb-4">
                  <div className="col-12 col-lg-5">
                    <div className="rounded-4 overflow-hidden border shadow-sm position-relative bg-light">
                      <button
                        type="button"
                        onClick={() => openRegistrationModal()}
                        title="Click banner to open Marathon Registration Form"
                        className="border-0 p-0 bg-transparent w-100 d-block"
                        style={{ cursor: 'pointer' }}
                      >
                        <img
                          src={MARATHON_EVENT.bannerImage}
                          alt="Saphale Lions Hill Marathon 2026 Official Banner"
                          className="img-fluid w-100 d-block"
                          style={{ maxHeight: '470px', objectFit: 'contain', background: '#ffffff' }}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => setBannerZoomOpen(true)}
                        className="btn btn-sm btn-dark bg-opacity-75 text-white position-absolute bottom-0 end-0 m-2 px-2 py-1"
                        style={{ fontSize: '0.72rem' }}
                      >
                        <i className="fa-solid fa-magnifying-glass-plus me-1" aria-hidden="true"></i>
                        Zoom Banner
                      </button>
                    </div>
                  </div>

                  <div className="col-12 col-lg-7">
                    <span
                      className="badge text-uppercase fw-bold px-3 py-2 mb-3"
                      style={{ background: '#fef3c7', color: '#92400e', letterSpacing: '0.6px' }}
                    >
                      Registration Open • Free Entry
                    </span>
                    <h3 className="fw-bold mb-2" style={{ color: '#0b2d6b' }}>
                      {MARATHON_EVENT.theme}
                    </h3>
                    <p className="text-muted mb-4" style={{ lineHeight: 1.65 }}>
                      Join the grand Hill Marathon of Saphale and take the pledge to build an
                      addiction-free, water-rich, and healthy India. Run for health, run for a
                      drug-free society, save water, and support organ donation awareness!
                    </p>

                    {/* Key Event Facts Grid */}
                    <div className="row g-3 mb-4">
                      <div className="col-sm-6">
                        <div className="p-3 rounded-3 border bg-light h-100">
                          <div className="small text-uppercase fw-bold text-primary mb-1">
                            <i className="fa-regular fa-calendar me-2" aria-hidden="true"></i>Date
                          </div>
                          <div className="fw-bold text-dark">{MARATHON_EVENT.dateLabel}</div>
                        </div>
                      </div>
                      <div className="col-sm-6">
                        <div className="p-3 rounded-3 border bg-light h-100">
                          <div className="small text-uppercase fw-bold text-primary mb-1">
                            <i className="fa-regular fa-clock me-2" aria-hidden="true"></i>Flag-off Time
                          </div>
                          <div className="fw-bold text-dark">{MARATHON_EVENT.timeLabel}</div>
                        </div>
                      </div>
                      <div className="col-12">
                        <div className="p-3 rounded-3 border bg-light">
                          <div className="small text-uppercase fw-bold text-danger mb-1">
                            <i className="fa-solid fa-location-dot me-2" aria-hidden="true"></i>Venue
                          </div>
                          <div className="fw-bold text-dark">{MARATHON_EVENT.venue}</div>
                        </div>
                      </div>
                      <div className="col-12">
                        <div
                          className="p-3 rounded-3 border"
                          style={{ background: '#f0fdf4', borderColor: '#bbf7d0' }}
                        >
                          <div className="small text-uppercase fw-bold text-success mb-1">
                            <i className="fa-solid fa-route me-2" aria-hidden="true"></i>Marathon Route
                          </div>
                          <div className="fw-bold text-dark">{MARATHON_EVENT.route}</div>
                        </div>
                      </div>
                    </div>

                    {/* Race Distance Tracks Overview */}
                    <div className="mb-4">
                      <p className="small fw-bold text-uppercase text-secondary mb-2">
                        Race Distance Tracks (Auto-assigned by Age &amp; Gender):
                      </p>
                      <div className="d-flex flex-wrap gap-2">
                        {RACE_DISTANCE_RULES.map((rule) => (
                          <span
                            key={rule.key}
                            className="badge rounded-pill px-3 py-2 fw-bold d-inline-flex align-items-center gap-2"
                            style={{
                              backgroundColor: '#ffffff',
                              color: rule.badgeColor,
                              border: `1.5px solid ${rule.badgeColor}`,
                              fontSize: '0.8rem',
                            }}
                          >
                            <i className="fa-solid fa-trophy" aria-hidden="true"></i>
                            <span>{rule.label}</span>
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Age Categories Overview */}
                    <div className="mb-4">
                      <p className="small fw-bold text-uppercase text-secondary mb-2">
                        Age Categories (Auto-assigned by DOB):
                      </p>
                      <div className="d-flex flex-wrap gap-2">
                        {AGE_CATEGORIES.map((ageCat) => (
                          <span
                            key={ageCat.value}
                            className="badge rounded-pill px-3 py-2 fw-bold d-inline-flex align-items-center gap-2"
                            style={{
                              backgroundColor: '#f8fafc',
                              color: ageCat.badgeColor,
                              border: `1.5px solid ${ageCat.badgeColor}`,
                              fontSize: '0.78rem',
                            }}
                          >
                            <i className="fa-solid fa-trophy" aria-hidden="true"></i>
                            <span>
                              {ageCat.shortLabel} ({ageCat.ageRangeLabel})
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Primary CTA Button */}
                    <button
                      type="button"
                      onClick={() => openRegistrationModal()}
                      className="btn btn-lg w-100 fw-bold text-uppercase shadow-sm"
                      style={{
                        background: 'linear-gradient(135deg, #facc15 0%, #f59e0b 100%)',
                        color: '#0f172a',
                        border: 'none',
                        borderRadius: '14px',
                        padding: '0.95rem 1.5rem',
                        letterSpacing: '0.8px',
                      }}
                    >
                      Register Now for Marathon 2026
                    </button>
                  </div>
                </div>

                {/* Partners Strip */}
                <div className="mt-4 pt-4 border-top">
                  <p
                    className="text-center text-uppercase fw-bold small text-secondary mb-4"
                    style={{ letterSpacing: '1px' }}
                  >
                    Organized &amp; Supported By
                  </p>
                  <div className="row g-3 row-cols-2 row-cols-md-3 row-cols-lg-5 justify-content-center">
                    {PARTNER_LOGOS.map((partner) => (
                      <div key={partner.name} className="col">
                        <div className="border rounded-4 p-3 text-center h-100 bg-light d-flex flex-column align-items-center justify-content-between">
                          <span className="text-uppercase fw-bold text-primary" style={{ fontSize: '0.68rem' }}>
                            {partner.role}
                          </span>
                          <img
                            src={partner.src}
                            alt={partner.alt}
                            className="my-2"
                            style={{ height: '76px', width: '100%', objectFit: 'contain' }}
                          />
                          <span className="fw-bold small text-dark">{partner.name}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Full Banner Zoom Modal */}
      {bannerZoomOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full Marathon Banner"
          onClick={() => setBannerZoomOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9995,
            background: 'rgba(15, 23, 42, 0.85)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ position: 'relative', maxWidth: '640px', width: '100%' }}
          >
            <button
              type="button"
              onClick={() => setBannerZoomOpen(false)}
              aria-label="Close banner preview"
              style={{
                position: 'absolute',
                top: -14,
                right: -14,
                width: 38,
                height: 38,
                borderRadius: '50%',
                border: 'none',
                background: '#ffffff',
                color: '#0f172a',
                fontWeight: 800,
                fontSize: 18,
                cursor: 'pointer',
                boxShadow: '0 6px 18px rgba(0,0,0,0.35)',
              }}
            >
              ✕
            </button>
            <img
              src={MARATHON_EVENT.bannerImage}
              alt="Saphale Lions Hill Marathon 2026 Banner"
              style={{
                width: '100%',
                maxHeight: '88vh',
                objectFit: 'contain',
                borderRadius: '14px',
                background: '#ffffff',
              }}
            />
          </div>
        </div>
      )}
    </section>
  );
}
