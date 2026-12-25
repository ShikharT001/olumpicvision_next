'use client';

import { useMemo, useRef, useState } from 'react';
import {
  MARATHON_EVENT,
  TSHIRT_SIZES,
  calculateAge,
  getAgeCategoryDisplayLabel,
  getAutoAssignedAgeCategory,
  getAutoAssignedRaceCategory,
  isMarathonRegistrationOpen,
} from '@/lib/marathon';

const INITIAL_FORM = {
  fullName: '',
  email: '',
  phone: '',
  emergencyContact: '',
  dob: '',
  gender: '',
  school: '',
  tshirtSize: '',
  pledgeAccepted: true,
};

const INITIAL_ERRORS = {
  fullName: '',
  email: '',
  phone: '',
  emergencyContact: '',
  dob: '',
  gender: '',
  school: '',
  document: '',
  pledgeAccepted: '',
};

export default function MarathonRegistrationForm({ onClose }) {
  const registrationOpen = isMarathonRegistrationOpen();
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [errors, setErrors] = useState(INITIAL_ERRORS);
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [registrationReceipt, setRegistrationReceipt] = useState(null);

  const [docState, setDocState] = useState({
    file: null,
    url: '',
    uploading: false,
    uploaded: false,
  });

  const docInputRef = useRef(null);

  const todayString = useMemo(() => {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }, []);

  const participantAge = useMemo(
    () => (formData.dob ? calculateAge(formData.dob) : null),
    [formData.dob]
  );

  const autoAgeCategory = useMemo(
    () => getAutoAssignedAgeCategory({ dob: formData.dob, gender: formData.gender }),
    [formData.dob, formData.gender]
  );

  const autoRaceCategory = useMemo(
    () => getAutoAssignedRaceCategory({ dob: formData.dob, gender: formData.gender }),
    [formData.dob, formData.gender]
  );

  const uploadDoc = async (file, label) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('label', label);
    const res = await fetch('/api/upload-document', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload failed');
    return data.url;
  };

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;

    if (name === 'phone' || name === 'emergencyContact') {
      const cleanValue = value.replace(/\D/g, '');
      if (cleanValue.length > 10) return;
      setFormData((prev) => ({ ...prev, [name]: cleanValue }));
    } else if (type === 'checkbox') {
      setFormData((prev) => ({ ...prev, [name]: checked }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }

    setErrors((prev) => ({ ...prev, [name]: '' }));
    if (submitError) setSubmitError('');
  };

  const validateForm = () => {
    let valid = true;
    const newErrors = { ...INITIAL_ERRORS };

    if (!formData.fullName.trim()) {
      newErrors.fullName = 'Full Name is required.';
      valid = false;
    } else if (formData.fullName.trim().length < 3) {
      newErrors.fullName = 'Name must be at least 3 characters.';
      valid = false;
    }

    if (!formData.email.trim()) {
      newErrors.email = 'Email Address is required.';
      valid = false;
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      newErrors.email = 'Please enter a valid email address.';
      valid = false;
    }

    if (!formData.phone) {
      newErrors.phone = 'Mobile number is required.';
      valid = false;
    } else if (!/^[6-9]\d{9}$/.test(formData.phone)) {
      newErrors.phone = 'Please enter a valid 10-digit Indian mobile number.';
      valid = false;
    }

    if (formData.emergencyContact && !/^[6-9]\d{9}$/.test(formData.emergencyContact)) {
      newErrors.emergencyContact = 'Emergency contact must be a valid 10-digit number.';
      valid = false;
    }

    if (!formData.dob) {
      newErrors.dob = 'Date of birth is required.';
      valid = false;
    } else {
      const age = calculateAge(formData.dob);
      if (age === null || age < 5 || age > 100 || !autoAgeCategory) {
        newErrors.dob = 'Participant must be between 5 and 100 years old as of race day (27 Dec 2026).';
        valid = false;
      }
    }

    if (!formData.gender) {
      newErrors.gender = 'Please select your gender.';
      valid = false;
    }

    if (!formData.school.trim()) {
      newErrors.school = 'School / College / Club / Locality is required.';
      valid = false;
    }

    if (!docState.uploaded || !docState.url) {
      newErrors.document = 'Please upload your identity proof (Aadhaar / School ID / PAN / Passport).';
      valid = false;
    }

    if (!formData.pledgeAccepted) {
      newErrors.pledgeAccepted = 'Please accept the marathon health & social cause pledge.';
      valid = false;
    }

    setErrors(newErrors);
    return valid;
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    if (!registrationOpen) return;
    if (!validateForm()) return;

    setIsSubmitting(true);

    try {
      let participantDocUrl = docState.url;
      if (!participantDocUrl && docState.file) {
        setDocState((prev) => ({ ...prev, uploading: true }));
        participantDocUrl = await uploadDoc(docState.file, 'participant');
        setDocState((prev) => ({
          ...prev,
          url: participantDocUrl,
          uploaded: true,
          uploading: false,
        }));
      }

      const resolvedAgeCategory = autoAgeCategory?.value || '';
      const resolvedRaceCategory = autoRaceCategory?.value || '';

      const response = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          ageCategory: resolvedAgeCategory,
          category: resolvedRaceCategory,
          documentUrl: participantDocUrl,
        }),
      });

      const responseData = await response.json();

      if (!response.ok) {
        throw new Error(responseData.error || 'Registration failed. Please try again.');
      }

      const cleanEmail = formData.email.trim().toLowerCase();
      const resolvedCategoryLabel =
        responseData.categoryLabel || autoRaceCategory?.label || resolvedRaceCategory;
      const resolvedAgeCategoryLabel =
        responseData.ageCategoryLabel ||
        getAgeCategoryDisplayLabel(resolvedAgeCategory, formData.gender) ||
        resolvedAgeCategory;

      setRegistrationReceipt({
        id: responseData.id,
        fullName: formData.fullName.trim(),
        phone: formData.phone,
        email: cleanEmail,
        categoryLabel: resolvedCategoryLabel,
        ageCategoryLabel: resolvedAgeCategoryLabel,
        message: responseData.message,
      });
    } catch (error) {
      console.error('Registration failed:', error);
      setSubmitError(error.message || 'Registration failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetForNew = () => {
    setRegistrationReceipt(null);
    setFormData(INITIAL_FORM);
    setErrors(INITIAL_ERRORS);
    setSubmitError('');
    setDocState({ file: null, url: '', uploading: false, uploaded: false });
    if (docInputRef.current) docInputRef.current.value = '';
  };

  if (registrationReceipt) {
    return (
      <div
        className="p-4 rounded-4 text-center border"
        style={{
          background: 'linear-gradient(135deg, #f0fdf4 0%, #ecfeff 100%)',
          borderColor: '#86efac',
        }}
        role="alert"
      >
        <div
          className="mx-auto mb-3 d-flex align-items-center justify-content-center rounded-circle"
          style={{
            width: 64,
            height: 64,
            background: '#16a34a',
            color: '#fff',
            fontSize: '1.75rem',
          }}
        >
          ✓
        </div>
        <h3 className="fw-bold text-success mb-2">Registration Submitted!</h3>
        <p className="text-secondary mb-4">{registrationReceipt.message}</p>

        <div className="bg-white rounded-4 p-3 p-sm-4 border mx-auto text-start mb-4" style={{ maxWidth: 520 }}>
          <div className="d-flex justify-content-between py-2 border-bottom">
            <span className="text-muted small">Runner Name</span>
            <span className="fw-bold">{registrationReceipt.fullName}</span>
          </div>
          {registrationReceipt.ageCategoryLabel && (
            <div className="d-flex justify-content-between py-2 border-bottom">
              <span className="text-muted small">Age Category</span>
              <span className="fw-bold text-success">{registrationReceipt.ageCategoryLabel}</span>
            </div>
          )}
          <div className="d-flex justify-content-between py-2 border-bottom">
            <span className="text-muted small">Selected Track</span>
            <span className="fw-bold text-primary">{registrationReceipt.categoryLabel}</span>
          </div>
          <div className="d-flex justify-content-between py-2 border-bottom">
            <span className="text-muted small">Mobile</span>
            <span className="fw-bold">{registrationReceipt.phone}</span>
          </div>
          <div className="d-flex justify-content-between py-2 border-bottom">
            <span className="text-muted small">Email</span>
            <span className="fw-bold text-break text-end">{registrationReceipt.email}</span>
          </div>
          <div className="d-flex justify-content-between py-2">
            <span className="text-muted small">Event</span>
            <span className="fw-semibold text-end small">
              {MARATHON_EVENT.dateLabel} • 6:30 AM<br />
              {MARATHON_EVENT.venue}
            </span>
          </div>
        </div>

        <p className="small fw-semibold mb-3 text-success">
          Your registration is saved and pending review. We&apos;ll send your confirmation email to {registrationReceipt.email} once the organizing team approves your entry.
        </p>

        <div
          className="rounded-4 p-3 mb-4 mx-auto border"
          style={{
            maxWidth: 520,
            backgroundColor: '#f0fdf4',
            borderColor: '#86efac',
          }}
        >
          <p className="fw-bold text-dark mb-2 small">
            Join this community for updates
          </p>
          <a
            href="https://chat.whatsapp.com/Kc2CdJqhnC5DnyHUTOZRkg"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-success rounded-pill px-4 py-2 fw-bold d-inline-flex align-items-center gap-2 shadow-sm"
          >
            <i className="fa-brands fa-whatsapp fs-5" aria-hidden="true"></i>
            <span>Join WhatsApp Community</span>
          </a>
        </div>

        <div className="d-flex flex-wrap justify-content-center gap-2">
          <button
            type="button"
            onClick={handleResetForNew}
            className="btn btn-outline-primary rounded-pill px-4 py-2 fw-bold"
          >
            Register Another Participant
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="btn btn-dark rounded-pill px-4 py-2 fw-bold"
            >
              Done
            </button>
          )}
        </div>
      </div>
    );
  }

  const isRowHighlighted = (ruleKey) => {
    if (!autoAgeCategory) return false;
    if (autoAgeCategory.value !== 'open') {
      return autoAgeCategory.value === ruleKey;
    }
    if (formData.gender === 'male') return ruleKey === 'open-men';
    if (formData.gender === 'female' || formData.gender === 'other') return ruleKey === 'open-women';
    return ruleKey === 'open-women' || ruleKey === 'open-men';
  };

  if (!registrationOpen) {
    return (
      <div
        className="p-4 p-sm-5 rounded-4 text-center border"
        role="alert"
        aria-live="polite"
        style={{
          background: 'linear-gradient(135deg, #fff7ed 0%, #fef2f2 100%)',
          borderColor: '#fdba74',
        }}
      >
        <div
          className="mx-auto mb-3 d-flex align-items-center justify-content-center rounded-circle shadow-sm"
          style={{
            width: 68,
            height: 68,
            background: '#dc2626',
            color: '#ffffff',
            fontSize: '1.75rem',
          }}
        >
          <i className="fa-solid fa-ban" aria-hidden="true"></i>
        </div>

        <span
          className="badge rounded-pill text-uppercase fw-bold px-3 py-2 mb-3"
          style={{
            backgroundColor: '#fee2e2',
            color: '#991b1b',
            letterSpacing: '0.7px',
          }}
        >
          Registration Disabled
        </span>

        <h3 className="fw-bold mb-2" style={{ color: '#7c2d12' }}>
          {MARATHON_EVENT.registrationClosedTitle}
        </h3>

        <p className="text-secondary mx-auto mb-4" style={{ maxWidth: 520, lineHeight: 1.65 }}>
          {MARATHON_EVENT.registrationClosedMessage}
        </p>

        <div
          className="bg-white rounded-4 p-3 p-sm-4 border mx-auto text-start mb-4"
          style={{ maxWidth: 520, borderColor: '#fed7aa' }}
        >
          <div className="d-flex justify-content-between gap-2 py-2 border-bottom">
            <span className="text-muted small">Event</span>
            <span className="fw-bold text-end small text-dark">{MARATHON_EVENT.title}</span>
          </div>
          <div className="d-flex justify-content-between gap-2 py-2 border-bottom">
            <span className="text-muted small">Race Date &amp; Time</span>
            <span className="fw-semibold text-end small text-dark">
              {MARATHON_EVENT.dateLabel} • {MARATHON_EVENT.timeLabel}
            </span>
          </div>
          <div className="d-flex justify-content-between gap-2 py-2 border-bottom">
            <span className="text-muted small">Venue</span>
            <span className="fw-semibold text-end small text-dark">{MARATHON_EVENT.venue}</span>
          </div>
          <div className="d-flex justify-content-between gap-2 pt-2">
            <span className="text-muted small">Application Status</span>
            <span className="fw-bold text-danger small">Closed (No New Entries)</span>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="btn btn-dark rounded-pill px-5 py-2 fw-bold"
          >
            Close
          </button>
        )}
      </div>
    );
  }

  return (
    <form id="marathon-modal-form" onSubmit={handleFormSubmit} noValidate>
      {!registrationOpen && (
        <div
          className="alert rounded-4 d-flex align-items-start gap-3 mb-4"
          role="status"
          style={{
            background: '#fff7ed',
            border: '1px solid #fdba74',
            color: '#7c2d12',
          }}
        >
          <i className="fa-solid fa-circle-info mt-1" aria-hidden="true"></i>
          <div>
            <strong className="d-block mb-1">Applications are closed</strong>
            <span>{MARATHON_EVENT.registrationClosedMessage}</span>
          </div>
        </div>
      )}

      {/* 3-Box Event Categories, Awards & Eligibility Summary Above Form Inputs */}
      <div className="row g-3 mb-4">
        {/* Box 1 – Race Categories */}
        <div className="col-12 col-md-4">
          <div
            className="h-100 p-3 rounded-4 border shadow-sm d-flex flex-column"
            style={{
              background: '#ffffff',
              borderColor: '#cbd5e1',
              borderTop: '4px solid #0b2d6b',
            }}
          >
            <div className="d-flex align-items-center justify-content-between gap-2 mb-1">
              <span className="fw-bold small text-uppercase" style={{ color: '#0b2d6b', letterSpacing: '0.4px' }}>
                🏃 Race Categories
              </span>
            </div>
            <div className="mb-2">
              <span
                className="badge rounded-pill fw-bold"
                style={{ backgroundColor: '#eff6ff', color: '#1d4ed8', fontSize: '0.7rem' }}
              >
                Palghar District (FREE)
              </span>
            </div>
            <ul className="list-unstyled mb-0 small d-flex flex-column gap-1">
              {[
                { key: 'u14', text: 'U14 Boys/Girls – 3 KM' },
                { key: 'u17', text: 'U17 Boys/Girls – 4 KM' },
                { key: 'u19', text: 'U19 Boys/Girls – 5 KM' },
                { key: 'open-women', text: 'Open Womens – 6 KM' },
                { key: 'open-men', text: 'Open Mens – 8 KM' },
              ].map((item) => {
                const active = isRowHighlighted(item.key);
                return (
                  <li
                    key={item.key}
                    className={`px-2 py-1 rounded-2 d-flex align-items-center justify-content-between ${active ? 'fw-bold text-white shadow-sm' : 'text-dark bg-light'
                      }`}
                    style={{
                      fontSize: '0.8rem',
                      backgroundColor: active ? '#0b2d6b' : undefined,
                      transition: 'all 0.2s ease',
                    }}
                  >
                    <span>{item.text}</span>
                    {active && <span style={{ fontSize: '0.68rem' }}>Selected</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* Box 2 – Awards & Benefits */}
        <div className="col-12 col-md-4">
          <div
            className="h-100 p-3 rounded-4 border shadow-sm d-flex flex-column"
            style={{
              background: '#ffffff',
              borderColor: '#cbd5e1',
              borderTop: '4px solid #f59e0b',
            }}
          >
            <div className="fw-bold small text-uppercase mb-1" style={{ color: '#b45309', letterSpacing: '0.4px' }}>
              🏆 Awards
            </div>
            <div className="mb-2">
              <span
                className="badge rounded-pill fw-bold"
                style={{ backgroundColor: '#fef3c7', color: '#92400e', fontSize: '0.7rem' }}
              >
                U14 • U17 • U19 • Open
              </span>
            </div>
            <div
              className="small text-dark d-flex flex-column gap-2 flex-grow-1 justify-content-center"
              style={{ fontSize: '0.81rem', lineHeight: 1.5 }}
            >
              <div className="p-2 rounded-3" style={{ backgroundColor: '#fffbeb', border: '1px solid #fde68a' }}>
                🥇 <strong>Top 3:</strong> Cash Prize + Trophy + Medal
              </div>
              <div className="p-2 rounded-3" style={{ backgroundColor: '#fffbeb', border: '1px solid #fde68a' }}>
                🎖️ <strong>All:</strong> Participation Finishing Medal &amp; E-Certificate
              </div>
            </div>
          </div>
        </div>

        {/* Box 3 – Eligibility & Rules */}
        <div className="col-12 col-md-4">
          <div
            className="h-100 p-3 rounded-4 border shadow-sm d-flex flex-column"
            style={{
              background: '#ffffff',
              borderColor: '#cbd5e1',
              borderTop: '4px solid #15803d',
            }}
          >
            <div className="fw-bold text-success small text-uppercase mb-2" style={{ letterSpacing: '0.4px' }}>
              📋 Eligibility
            </div>
            <div className="small text-dark d-flex flex-column gap-2" style={{ fontSize: '0.8rem', lineHeight: 1.45 }}>
              <div className="py-1 px-2 rounded-2 bg-light">
                ✅ U14, U17, U19 &amp; Open Palghar District Only
              </div>
              <div className="py-1 px-2 rounded-2 bg-light">
                ❌ Ineligible participants will be disqualified.
              </div>
              <div className="py-1 px-2 rounded-2 bg-light">
                🚫 Entry fee is not there
              </div>
              <div className="py-1 px-2 rounded-2 bg-light">
                🥤 Refreshments for all participants.
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Section Header before Form Inputs */}
      <div className="d-flex align-items-center justify-content-between border-bottom pb-2 mb-3">
        <h6 className="fw-bold text-uppercase mb-0" style={{ color: '#0b2d6b', letterSpacing: '0.6px', fontSize: '0.82rem' }}>
          Participant Registration Details
        </h6>
        <span className="text-muted small" style={{ fontSize: '0.75rem' }}>
          * Required fields
        </span>
      </div>

      {submitError && (
        <div className="alert alert-danger rounded-3 mb-4" role="alert">
          <strong>Unable to submit:</strong> {submitError}
        </div>
      )}

      <fieldset disabled={!registrationOpen || isSubmitting} style={{ border: 0, margin: 0, padding: 0 }}>
        <div className="row g-3">
          {/* Full Name */}
          <div className="col-md-6">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              Full Name (As per Govt ID) *
            </label>
            <input
              type="text"
              name="fullName"
              className={`form-control ${errors.fullName ? 'is-invalid' : ''}`}
              placeholder="Enter your full name"
              value={formData.fullName}
              onChange={handleInputChange}
              required
            />
            {errors.fullName && <div className="invalid-feedback">{errors.fullName}</div>}
          </div>

          {/* Mobile Number */}
          <div className="col-md-6">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              Mobile / WhatsApp Number *
            </label>
            <input
              type="tel"
              name="phone"
              maxLength={10}
              className={`form-control ${errors.phone ? 'is-invalid' : ''}`}
              placeholder="10-digit mobile number"
              value={formData.phone}
              onChange={handleInputChange}
              required
            />
            {errors.phone && <div className="invalid-feedback">{errors.phone}</div>}
          </div>

          {/* Email Address */}
          <div className="col-md-6">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              Email Address *
            </label>
            <input
              type="email"
              name="email"
              className={`form-control ${errors.email ? 'is-invalid' : ''}`}
              placeholder="name@example.com"
              value={formData.email}
              onChange={handleInputChange}
              required
            />
            {errors.email && <div className="invalid-feedback">{errors.email}</div>}
          </div>

          {/* Emergency Contact */}
          <div className="col-md-6">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              Emergency Contact (Optional)
            </label>
            <input
              type="tel"
              name="emergencyContact"
              maxLength={10}
              className={`form-control ${errors.emergencyContact ? 'is-invalid' : ''}`}
              placeholder="Family / guardian mobile number"
              value={formData.emergencyContact}
              onChange={handleInputChange}
            />
            {errors.emergencyContact && (
              <div className="invalid-feedback">{errors.emergencyContact}</div>
            )}
          </div>

          {/* Date of Birth */}
          <div className="col-md-4">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              Date of Birth *
            </label>
            <input
              type="date"
              name="dob"
              max={todayString}
              className={`form-control ${errors.dob ? 'is-invalid' : ''}`}
              value={formData.dob}
              onChange={handleInputChange}
              required
            />
            {errors.dob ? (
              <div className="invalid-feedback">{errors.dob}</div>
            ) : participantAge !== null ? (
              <div
                className={`form-text fw-semibold small ${participantAge >= 5 && participantAge <= 100 ? 'text-success' : 'text-danger'
                  }`}
              >
                {participantAge >= 5 && participantAge <= 100
                  ? `Race-day age: ${participantAge} yrs`
                  : `Age (${participantAge} yrs) must be 5–100 yrs`}
              </div>
            ) : null}
          </div>

          {/* Gender */}
          <div className="col-md-4">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              Gender *
            </label>
            <select
              name="gender"
              className={`form-select ${errors.gender ? 'is-invalid' : ''}`}
              value={formData.gender}
              onChange={handleInputChange}
              required
            >
              <option value="">Select Gender</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </select>
            {errors.gender && <div className="invalid-feedback">{errors.gender}</div>}
          </div>

          {/* T-Shirt Size
          <div className="col-md-4">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              T-Shirt Size (Optional)
            </label>
            <select
              name="tshirtSize"
              className="form-select"
              value={formData.tshirtSize}
              onChange={handleInputChange}
            >
              <option value="">Select Size</option>
              {TSHIRT_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div> */}

          {/* Age Category (Auto-assigned from DOB & Gender) */}
          <div className="col-md-6">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              Age Category (Auto-Assigned) *
            </label>
            <div
              className="form-control d-flex align-items-center justify-content-between gap-2"
              style={{
                backgroundColor: autoAgeCategory ? '#f0fdf4' : '#f8fafc',
                borderColor: autoAgeCategory
                  ? autoAgeCategory.badgeColor
                  : errors.dob
                    ? '#dc3545'
                    : '#dee2e6',
                minHeight: '38px',
              }}
              aria-live="polite"
            >
              {autoAgeCategory ? (
                <>
                  <span className="fw-bold" style={{ color: autoAgeCategory.badgeColor }}>
                    {autoAgeCategory.label}
                  </span>
                  <span
                    className="badge rounded-pill"
                    style={{
                      backgroundColor: autoAgeCategory.badgeColor,
                      color: '#ffffff',
                    }}
                  >
                    Age {participantAge} yrs
                  </span>
                </>
              ) : formData.dob ? (
                <span className="text-danger small fw-semibold">
                  Not eligible (race-day age must be 5–100 yrs)
                </span>
              ) : (
                <span className="text-muted">Enter Date of Birth to auto-detect</span>
              )}
            </div>
            {autoAgeCategory ? (
              <div className="form-text text-success fw-semibold small">
                {autoAgeCategory.description}
              </div>
            ) : (
              <div className="form-text text-muted small">
                Auto-selected from DOB: U14 (01/01/2013+), U17 (01/01/2010+), U19 (01/01/2008+), Open (Before 01/01/2008).
              </div>
            )}
          </div>

          {/* Marathon Distance (Auto-assigned from Age Category & Gender) */}
          <div className="col-md-6">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              Marathon Distance Track (Auto-Assigned) *
            </label>
            <div
              className="form-control d-flex align-items-center justify-content-between gap-2"
              style={{
                backgroundColor: autoRaceCategory ? '#eff6ff' : '#f8fafc',
                borderColor: autoRaceCategory
                  ? autoRaceCategory.badgeColor
                  : errors.dob || errors.gender
                    ? '#dc3545'
                    : '#dee2e6',
                minHeight: '38px',
              }}
              aria-live="polite"
            >
              {autoRaceCategory ? (
                <>
                  <span className="fw-bold" style={{ color: autoRaceCategory.badgeColor }}>
                    {autoRaceCategory.label}
                  </span>
                  <span
                    className="badge rounded-pill"
                    style={{
                      backgroundColor: autoRaceCategory.badgeColor,
                      color: '#ffffff',
                    }}
                  >
                    {autoRaceCategory.distanceKm} KM
                  </span>
                </>
              ) : autoAgeCategory && !formData.gender ? (
                <span className="text-primary small fw-semibold">
                  Select Gender to assign (6 KM Women / 8 KM Men)
                </span>
              ) : formData.dob ? (
                <span className="text-danger small fw-semibold">
                  Not eligible (race-day age must be 5–100 yrs)
                </span>
              ) : (
                <span className="text-muted">Auto-selected after entering DOB</span>
              )}
            </div>
            {autoRaceCategory ? (
              <div className="form-text text-primary fw-semibold small">
                {autoRaceCategory.description}
              </div>
            ) : (
              <div className="form-text text-muted small">
                U14: 3 KM • U17: 4 KM • U19: 5 KM • Open Womens: 6 KM • Open Mens: 8 KM
              </div>
            )}
          </div>

          {/* School / College / Club / Locality */}
          <div className="col-12">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              School / College / Club / Village *
            </label>
            <input
              type="text"
              name="school"
              className={`form-control ${errors.school ? 'is-invalid' : ''}`}
              placeholder="Enter institution, club, or locality"
              value={formData.school}
              onChange={handleInputChange}
              required
            />
            {errors.school && <div className="invalid-feedback">{errors.school}</div>}
          </div>

          {/* Identity Proof Upload */}
          <div className="col-12">
            <div
              className="p-3 rounded-4"
              style={{
                background: 'linear-gradient(135deg, rgba(11,45,107,0.04), rgba(250,204,21,0.08))',
                border: '2px dashed rgba(11, 45, 107, 0.25)',
              }}
            >
              <span
                className="badge text-uppercase mb-2"
                style={{ background: '#0b2d6b', color: '#fff', letterSpacing: '0.7px' }}
              >
                Identity Verification — Required
              </span>
              <p className="text-muted small mb-2">
                Upload a valid ID proof (Aadhaar Card, School/College ID, PAN, Passport, or Driving Licence). Accepted: JPG, PNG, WEBP, PDF — max 5 MB.
              </p>

              {!docState.uploaded ? (
                <div className="d-flex align-items-center gap-3 flex-wrap">
                  <input
                    id="marathon-modal-doc-upload"
                    ref={docInputRef}
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp,application/pdf"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setErrors((prev) => ({ ...prev, document: '' }));
                      setDocState({ file, url: '', uploading: true, uploaded: false });
                      try {
                        const url = await uploadDoc(file, 'participant');
                        setDocState({ file, url, uploading: false, uploaded: true });
                      } catch (err) {
                        setDocState({ file: null, url: '', uploading: false, uploaded: false });
                        setErrors((prev) => ({
                          ...prev,
                          document: err.message || 'Upload failed. Please try again.',
                        }));
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-outline-primary btn-sm fw-semibold px-3 py-2"
                    style={{ borderRadius: 10 }}
                    onClick={() => docInputRef.current?.click()}
                    disabled={docState.uploading}
                  >
                    {docState.uploading ? 'Uploading document...' : 'Choose ID Document'}
                  </button>
                  {docState.file && !docState.uploading && (
                    <span className="text-muted small">{docState.file.name}</span>
                  )}
                </div>
              ) : (
                <div
                  className="d-flex align-items-center gap-3 flex-wrap p-2 px-3 rounded-3"
                  style={{
                    background: 'rgba(22, 163, 74, 0.08)',
                    border: '1px solid rgba(22, 163, 74, 0.35)',
                  }}
                >
                  <span className="fw-bold text-success small">✓ ID Document Uploaded</span>
                  <span className="small text-muted">{docState.file?.name || 'Attached'}</span>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-danger ms-auto"
                    onClick={() => {
                      setDocState({ file: null, url: '', uploading: false, uploaded: false });
                      if (docInputRef.current) docInputRef.current.value = '';
                    }}
                  >
                    Remove
                  </button>
                </div>
              )}

              {docState.uploaded && docState.url && (
                <div className="mt-2">
                  {docState.file?.type?.startsWith('image/') ||
                    docState.url.startsWith('data:image/') ||
                    docState.url.match(/\.(jpg|jpeg|png|webp|gif)/i) ? (
                    <div className="bg-light p-2 rounded-3 border text-center">
                      <img
                        src={docState.url}
                        alt="Identity Proof Preview"
                        style={{ maxWidth: '100%', maxHeight: '130px', objectFit: 'contain', borderRadius: 8 }}
                      />
                    </div>
                  ) : (
                    <div className="d-flex align-items-center gap-2 bg-light px-3 py-2 rounded-3 border small text-dark">
                      <i className="fa-solid fa-file-pdf text-danger" aria-hidden="true"></i>
                      <span className="text-truncate">{docState.file?.name || 'PDF Document Ready'}</span>
                    </div>
                  )}
                </div>
              )}

              {errors.document && (
                <div className="invalid-feedback d-block mt-2">{errors.document}</div>
              )}
            </div>
          </div>

          {/* Pledge Checkbox */}
          <div className="col-12">
            <div className="form-check p-3 rounded-3 bg-light border ps-5">
              <input
                id="modalPledgeAccepted"
                type="checkbox"
                name="pledgeAccepted"
                className={`form-check-input ${errors.pledgeAccepted ? 'is-invalid' : ''}`}
                checked={formData.pledgeAccepted}
                onChange={handleInputChange}
              />
              <label htmlFor="modalPledgeAccepted" className="form-check-label small text-dark">
                <strong>Marathon Pledge &amp; Declaration:</strong> I pledge to support an
                Addiction-Free Youth, Water Conservation, and Organ Donation Awareness, and I
                confirm that I am medically fit to participate in the Saphale Lions Hill Marathon 2026.
              </label>
              {errors.pledgeAccepted && (
                <div className="invalid-feedback d-block">{errors.pledgeAccepted}</div>
              )}
            </div>
          </div>

          {/* Submit Button */}
          <div className="col-12 mt-3">
            <button
              type="submit"
              className="btn btn-lg w-100 fw-bold text-uppercase shadow-sm"
              disabled={!registrationOpen || isSubmitting || docState.uploading}
              style={{
                background: registrationOpen
                  ? 'linear-gradient(135deg, #facc15 0%, #f59e0b 100%)'
                  : '#e2e8f0',
                color: registrationOpen ? '#0f172a' : '#475569',
                border: 'none',
                borderRadius: '12px',
                padding: '0.85rem 1.5rem',
                letterSpacing: '0.8px',
                cursor: registrationOpen ? 'pointer' : 'not-allowed',
              }}
            >
              {isSubmitting
                ? 'Submitting Registration...'
                : registrationOpen
                  ? 'Submit Marathon Registration'
                  : 'Applications Closed'}
            </button>
          </div>
        </div>
      </fieldset>
    </form>
  );
}
